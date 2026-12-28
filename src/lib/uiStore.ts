import { create } from "zustand";
import {
  ARENA_START_W,
  ARENA_START_D,
  ARENA_MAX_W,
  ARENA_MAX_D,
  GROW_FACTOR,
} from "./arena";
import type { ScoreRow } from "./scores";

type DashInfo = {
  active: boolean;
  id: number; // her dash için artan id (yeniden tetikleme)
  ox: number; // başlangıç
  oy: number;
  oz: number;
  heading: number;
};

type UIState = {
  isTouch: boolean;
  hasFlown: boolean;

  username: string;
  coins: number;
  leaderboard: ScoreRow[];

  arenaW: number;
  arenaD: number;
  boxesCollected: number;

  dash: DashInfo;

  patch: (p: Partial<Pick<UIState, "isTouch" | "hasFlown" | "username">>) => void;
  setCoins: (c: number) => void;
  setLeaderboard: (rows: ScoreRow[]) => void;
  collectBox: () => number; // coin miktarını döndürür
  startDash: (ox: number, oy: number, oz: number, heading: number) => void;
};

export const useUI = create<UIState>((set, get) => ({
  isTouch: false,
  hasFlown: false,

  username: "",
  coins: 0,
  leaderboard: [],

  arenaW: ARENA_START_W,
  arenaD: ARENA_START_D,
  boxesCollected: 0,

  dash: { active: false, id: 0, ox: 0, oy: 0, oz: 0, heading: 0 },

  patch: (p) => set(p),

  setCoins: (c) => set({ coins: c }),

  setLeaderboard: (rows) => set({ leaderboard: rows }),

  collectBox: () => {
    const s = get();
    const coins = s.coins + 10;
    const collected = s.boxesCollected + 1;
    // zemin büyüsün (tavana kadar)
    const w = Math.min(ARENA_MAX_W, s.arenaW * GROW_FACTOR);
    const d = Math.min(ARENA_MAX_D, s.arenaD * GROW_FACTOR);
    set({ coins, boxesCollected: collected, arenaW: w, arenaD: d });
    return coins;
  },

  startDash: (ox, oy, oz, heading) =>
    set((st) => ({
      dash: {
        active: true,
        id: st.dash.id + 1,
        ox,
        oy,
        oz,
        heading,
      },
    })),
}));
