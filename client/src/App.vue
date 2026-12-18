<script setup lang="ts">
// T11 (C1) + T13 (C2): root component — thin view switch over the T10
// state machine. Owns the live session: the socket (T09) and the room
// snapshot (T13 useRoomState, kept live from R8 events) so later screens
// (T32/T33 game) can share the same socket and state.
import { computed, ref, watch } from 'vue';
import type {
  BoardClearResult,
  GameStartPayload,
  GameStartResult,
  GuessSubmitResult,
  RoomState,
} from '../../shared/src/protocol.ts';
import JoinHome from './components/JoinHome.vue';
import Lobby from './components/Lobby.vue';
import StartGame from './components/StartGame.vue';
import GameView from './components/GameView.vue';
import TurnEndOverlay from './components/TurnEndOverlay.vue';
import GameOver from './components/GameOver.vue';
import { useAppView } from './composables/useAppView.ts';
import type { GameSocket } from './composables/useSocket.ts';
import { useRoomState } from './composables/useRoomState.ts';
import { useCanvas } from './composables/useCanvas.ts';
import { useGame } from './stores/gameStore.ts';
import { useReconnect, type UseReconnect } from './composables/useReconnect.ts';
import { loadJoinPrefs } from './composables/joinConfig.ts';
import type { GameSettings } from './lib/startConfig.ts';

// Destructured so `view` is a top-level ref binding (auto-unwrapped in the
// template); `go`/`reset` are the T10 state machine controls; `goAny` is the
// escape hatch for reconnection (R7) landing on the correct room view.
const { view, go, goAny, reset } = useAppView();
const socket = ref<GameSocket | null>(null);
const room = useRoomState(null);
// T33: the session also owns the live game view (T29) and the canvas board
// (T20) so the game screen can share them; both attach to the socket on join.
const game = useGame();
const board = useCanvas();
// Top-level ref binding so the template auto-unwraps it (and vue-tsc sees
// `RoomState | null`, not `Ref<...>`).
const roomState = room.state;
const mySocketId = computed(() => socket.value?.id ?? '');

// C6 "play again": the previous game's settings, prefilled into C3 (T34 sets
// this when the game ends; T32 renders it when the start view opens).
const lastSettings = ref<GameSettings | null>(null);

// C5: derived helpers for the game screen (host check from the snapshot).
const myIsHost = computed(() => {
  const s = roomState.value;
  if (s === null) return false;
  return s.players.some((p) => p.socketId === mySocketId.value && p.isHost);
});
// C6: socket id → display name, for the overlays (solvers / scoreboard).
const nameById = computed(() => {
  const map: Record<string, string> = {};
  const s = roomState.value;
  if (s !== null) {
    for (const p of s.players) map[p.socketId] = p.name;
  }
  return map;
});

// T35 (R7): the reconnection controller for the current session socket (armed
// on join, stopped on leave / room-gone). `null` outside a session.
let reconnect: UseReconnect | null = null;

/** Tear the whole session down and return to home (leave / room-gone / fatal). */
function teardownSession(): void {
  reconnect?.stop();
  reconnect = null;
  room.detach();
  room.clear();
  game.detach();
  game.reset();
  board.detach();
  socket.value?.disconnect();
  socket.value = null;
  lastSettings.value = null;
  reset(); // → home
}

/**
 * T35 (R7): arm re-join on the session socket. On a drop (while in a room) it
 * re-connects and re-joins with the SAME stored code+name (no host key — R4);
 * the join ack is a full authoritative snapshot (R7) so we re-sync from it and
 * land on the right room view (host seat re-derived from `isHost` — R5).
 */
function armReconnect(sock: GameSocket): void {
  reconnect?.stop();
  reconnect = useReconnect({
    socket: sock,
    inRoom: () => roomState.value !== null,
    stored: () => {
      const prefs = loadJoinPrefs();
      return prefs.code !== '' && prefs.name !== ''
        ? { code: prefs.code, name: prefs.name }
        : null;
    },
    onRejoined: (_s, state) => {
      // R7: authoritative snapshot — re-sync every part of the session.
      room.set(state);
      board.adopt(state.board);
      game.set(state.game);
      goAny(state.game !== null ? 'game' : 'lobby');
    },
    onHome: () => {
      // Room gone / re-join failed → back to the home flow (R7).
      teardownSession();
    },
  });
  reconnect.start();
}

function handleJoined(payload: { socket: GameSocket; state: RoomState }): void {
  if (!go('lobby')) {
    // Illegal transition (defensive): don't leak a connected socket.
    payload.socket.disconnect();
    return;
  }
  socket.value = payload.socket;
  // R7: the join ack snapshot is authoritative; R8 events keep it live.
  room.set(payload.state);
  room.attach(payload.socket);
  // T33: the game + board share the same socket for the whole session.
  game.attach(payload.socket);
  board.attachSocket(payload.socket);
  game.set(payload.state.game);
  board.adopt(payload.state.board);
  // T35 (R7): arm re-join for this session socket.
  armReconnect(payload.socket);
}

function leaveRoom(): void {
  teardownSession();
}

/** Host pressed "Start game" in the lobby → C3 start view (form is T32). */
function startGame(): void {
  go('start');
}

// The server starts a turn for EVERYONE (R27): `turn:started` flips the game
// store to 'running'. Non-hosts sit in the lobby (the start button is
// host-only), so nothing else moves their view — flip them into the game view
// as soon as the first turn starts. (`start → game` and `lobby → game` are
// legal transitions; see useAppView.)
watch(
  () => game.state.value.status,
  (status) => {
    if (status === 'running' && view.value !== 'game') {
      go('game');
    }
  },
);

/** C3 confirmed: the host's `game:start` succeeded → the game view (T33). */
function handleGameStarted(): void {
  go('game');
}

function backToLobby(): void {
  go('lobby');
}

/**
 * C3 → C4/C5: the app owns the socket, so it owns the `game:start` ack call
 * (thin .vue, tested .ts). The socket call lives here (in .ts), NOT as a
 * template prop — passing the socket.io `Socket` (private members) through a
 * Vue prop hits a vue-tsc nominal-identity quirk. A plain callback flows fine.
 */
function sendGameStart(config: GameStartPayload): Promise<GameStartResult> {
  const sock = socket.value;
  if (sock === null) return Promise.resolve({ ok: false, reason: 'not-host' });
  // C6: remember the settings of the game being started, so the host's
  // "play again" (GameOver) prefills C3 with them (T30 prefillAfterPlayAgain).
  lastSettings.value = {
    words: typeof config.words === 'string' ? config.words : '',
    rounds: typeof config.rounds === 'number' ? config.rounds : 3,
    roundTime: typeof config.roundTime === 'number' ? config.roundTime : 60,
  };
  return sock.emitWithAck('game:start', config);
}

/** C5 guesser: the app owns the socket, so it owns the `guess:submit` ack. */
function submitGuess(word: string): Promise<GuessSubmitResult> {
  const sock = socket.value;
  if (sock === null) return Promise.resolve({ ok: false, reason: 'not-in-turn' });
  return sock.emitWithAck('guess:submit', { word });
}

/** C7/R17: the host clears the board (host-gated server-side). */
function clearBoard(): Promise<BoardClearResult> {
  const sock = socket.value;
  if (sock === null) return Promise.resolve({ ok: false, reason: 'not-host' });
  return sock.emitWithAck('board:clear');
}

/** C6 (T34): host "play again" — back to C3 with the previous settings. */
function playAgain(): void {
  go('start');
}
</script>

<template>
  <main
    class="app"
    :class="{ 'app--wide': view === 'game' }"
  >
    <h1 class="app__title">
      Drawing With Friends
    </h1>

    <JoinHome
      v-if="view === 'home'"
      @joined="handleJoined"
    />

    <!-- T13 (C2): lobby — room code, live player list, host banner, start.
         The socket + snapshot it renders live from R8 events is owned here. -->
    <Lobby
      v-else-if="view === 'lobby'"
      :state="roomState"
      :my-socket-id="mySocketId"
      @start="startGame"
      @leave="leaveRoom"
    />

    <!-- T32 (C3): start screen — host form (words/rounds/roundTime, T30)
         with live parse feedback + R20 sufficiency warning; non-hosts wait. -->
    <StartGame
      v-else-if="view === 'start'"
      :state="roomState"
      :my-socket-id="mySocketId"
      :initial="lastSettings"
      :start="sendGameStart"
      @started="handleGameStarted"
      @cancel="backToLobby"
    />

    <!-- T33 (C4/C5): the game views (drawer + guesser). App owns the game
         store (T29), the canvas board (T20) and the socket; GameView renders.
         T34 overlays (turn-end / game-over) sit on top of this view. -->
    <GameView
      v-else-if="view === 'game'"
      :state="game.state.value"
      :room="roomState"
      :my-socket-id="mySocketId"
      :board="board"
      :is-host="myIsHost"
      :guess="submitGuess"
      :clear-board="clearBoard"
      @leave="leaveRoom"
    />

    <!-- Defensive fallback for an unknown view. It MUST sit directly after the
         view chain above: Vue binds `v-else` to the nearest preceding `v-if`,
         so placing it after the overlay blocks would chain it to GameOver and
         render it on every screen. -->
    <p
      v-else
      class="muted"
    >
      Something went wrong — reload to try again.
    </p>

    <!-- T34 (C6): overlays render above the game view. Turn-end is passive
         (the server holds the ended turn for a moment — the overlay announces
         the word, the solvers and who is up next — then advances); game-over
         has the host "play again" + everyone "leave". The <Transition>
         wrappers give both a soft fade in/out on enter/leave. -->
    <Transition name="overlay">
      <TurnEndOverlay
        v-if="view === 'game' && game.state.value.status === 'running' && game.state.value.lastTurn !== null"
        :turn="game.state.value.lastTurn"
        :names="nameById"
      />
    </Transition>
    <Transition name="overlay">
      <GameOver
        v-if="view === 'game' && game.state.value.status === 'ended' && game.state.value.finalScoreboard !== null"
        :scoreboard="game.state.value.finalScoreboard"
        :names="nameById"
        :is-host="myIsHost"
        :my-socket-id="mySocketId"
        @play-again="playAgain"
        @leave="leaveRoom"
      />
    </Transition>
  </main>
</template>

<style scoped>
.app__title {
  margin-top: 0;
}
.start {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  align-items: flex-start;
}
/* Overlay enter/leave fade (the <Transition name="overlay"> wrappers above).
   The overlay components also animate their own cards on mount. */
.overlay-enter-active,
.overlay-leave-active {
  transition: opacity 0.25s ease;
}
.overlay-enter-from,
.overlay-leave-to {
  opacity: 0;
}
</style>
