import type { MatePuzzle } from "./mate";

/**
 * Mate puzzles checked before being embedded here.
 *
 * The mate-in-1 and mate-in-2 puzzles were generated at build time with
 * `generateMatePuzzle` and validated by the same solver. Mate-in-3 and
 * mate-in-4 puzzles were generated offline with Stockfish 19 Lite and replayed
 * move by move until mate; the browser replays their stored `line` because the
 * exhaustive solver is far too slow for those depths.
 *
 * Every puzzle has the strong side to move, the lone king is not already in
 * check, and `moves` counts the attacker moves of a forced mate.
 */
export const MATE_PUZZLES: MatePuzzle[] = [
  {
    "id": "1-8/8/K7/8/1Q6/8/5R2/3k4 w - - 0 1",
    "fen": "8/8/K7/8/1Q6/8/5R2/3k4 w - - 0 1",
    "moves": 1,
    "solution": {
      "from": "b4",
      "to": "d2",
      "san": "Qd2#",
      "uci": "b4d2"
    },
    "material": "Dame et tour"
  },
  {
    "id": "1-8/k7/8/8/8/1R6/7K/1Q6 w - - 0 1",
    "fen": "8/k7/8/8/8/1R6/7K/1Q6 w - - 0 1",
    "moves": 1,
    "solution": {
      "from": "b3",
      "to": "a3",
      "san": "Ra3#",
      "uci": "b3a3"
    },
    "material": "Dame et tour"
  },
  {
    "id": "1-8/8/8/8/k7/1R6/8/4KQ2 w - - 0 1",
    "fen": "8/8/8/8/k7/1R6/8/4KQ2 w - - 0 1",
    "moves": 1,
    "solution": {
      "from": "f1",
      "to": "b5",
      "san": "Qb5#",
      "uci": "f1b5"
    },
    "material": "Dame et tour"
  },
  {
    "id": "1-8/8/8/6R1/7k/8/3Q3K/8 w - - 0 1",
    "fen": "8/8/8/6R1/7k/8/3Q3K/8 w - - 0 1",
    "moves": 1,
    "solution": {
      "from": "d2",
      "to": "f4",
      "san": "Qf4#",
      "uci": "d2f4"
    },
    "material": "Dame et tour"
  },
  {
    "id": "1-6R1/4K3/8/8/8/8/5R2/2k5 w - - 0 1",
    "fen": "6R1/4K3/8/8/8/8/5R2/2k5 w - - 0 1",
    "moves": 1,
    "solution": {
      "from": "g8",
      "to": "g1",
      "san": "Rg1#",
      "uci": "g8g1"
    },
    "material": "Deux tours"
  },
  {
    "id": "1-7k/8/1R6/8/8/8/8/5KR1 w - - 0 1",
    "fen": "7k/8/1R6/8/8/8/8/5KR1 w - - 0 1",
    "moves": 1,
    "solution": {
      "from": "b6",
      "to": "h6",
      "san": "Rh6#",
      "uci": "b6h6"
    },
    "material": "Deux tours"
  },
  {
    "id": "1-k7/4Q3/8/8/8/1K6/2R5/8 w - - 0 1",
    "fen": "k7/4Q3/8/8/8/1K6/2R5/8 w - - 0 1",
    "moves": 1,
    "solution": {
      "from": "c2",
      "to": "c8",
      "san": "Rc8#",
      "uci": "c2c8"
    },
    "material": "Dame et tour"
  },
  {
    "id": "1-5k2/7R/8/8/8/8/1K6/R7 w - - 0 1",
    "fen": "5k2/7R/8/8/8/8/1K6/R7 w - - 0 1",
    "moves": 1,
    "solution": {
      "from": "a1",
      "to": "a8",
      "san": "Ra8#",
      "uci": "a1a8"
    },
    "material": "Deux tours"
  },
  {
    "id": "1-8/8/5K1k/4R1R1/8/8/8/8 w - - 0 1",
    "fen": "8/8/5K1k/4R1R1/8/8/8/8 w - - 0 1",
    "moves": 1,
    "solution": {
      "from": "g5",
      "to": "h5",
      "san": "Rh5#",
      "uci": "g5h5"
    },
    "material": "Deux tours"
  },
  {
    "id": "1-8/8/6R1/1R6/8/4K3/k7/8 w - - 0 1",
    "fen": "8/8/6R1/1R6/8/4K3/k7/8 w - - 0 1",
    "moves": 1,
    "solution": {
      "from": "g6",
      "to": "a6",
      "san": "Ra6#",
      "uci": "g6a6"
    },
    "material": "Deux tours"
  },
  {
    "id": "1-8/8/8/8/1Q6/5K2/8/5k2 w - - 0 1",
    "fen": "8/8/8/8/1Q6/5K2/8/5k2 w - - 0 1",
    "moves": 1,
    "solution": {
      "from": "b4",
      "to": "b1",
      "san": "Qb1#",
      "uci": "b4b1"
    },
    "material": "Dame"
  },
  {
    "id": "1-2k5/8/2K5/Q7/3R4/8/8/8 w - - 0 1",
    "fen": "2k5/8/2K5/Q7/3R4/8/8/8 w - - 0 1",
    "moves": 1,
    "solution": {
      "from": "a5",
      "to": "a8",
      "san": "Qa8#",
      "uci": "a5a8"
    },
    "material": "Dame et tour"
  },
  {
    "id": "2-5Q2/k7/8/8/K7/8/1R6/8 w - - 0 1",
    "fen": "5Q2/k7/8/8/K7/8/1R6/8 w - - 0 1",
    "moves": 2,
    "solution": {
      "from": "f8",
      "to": "g8",
      "san": "Qg8",
      "uci": "f8g8"
    },
    "material": "Dame et tour"
  },
  {
    "id": "2-8/8/K7/5R2/1k6/7Q/8/8 w - - 0 1",
    "fen": "8/8/K7/5R2/1k6/7Q/8/8 w - - 0 1",
    "moves": 2,
    "solution": {
      "from": "h3",
      "to": "d3",
      "san": "Qd3",
      "uci": "h3d3"
    },
    "material": "Dame et tour"
  },
  {
    "id": "2-2k5/3R4/4R3/6K1/8/8/8/8 w - - 0 1",
    "fen": "2k5/3R4/4R3/6K1/8/8/8/8 w - - 0 1",
    "moves": 2,
    "solution": {
      "from": "e6",
      "to": "e7",
      "san": "Ree7",
      "uci": "e6e7"
    },
    "material": "Deux tours"
  },
  {
    "id": "2-7R/7R/8/8/4K3/8/k7/8 w - - 0 1",
    "fen": "7R/7R/8/8/4K3/8/k7/8 w - - 0 1",
    "moves": 2,
    "solution": {
      "from": "h8",
      "to": "b8",
      "san": "Rb8",
      "uci": "h8b8"
    },
    "material": "Deux tours"
  },
  {
    "id": "2-8/8/6K1/2R5/R7/7k/8/8 w - - 0 1",
    "fen": "8/8/6K1/2R5/R7/7k/8/8 w - - 0 1",
    "moves": 2,
    "solution": {
      "from": "c5",
      "to": "g5",
      "san": "Rg5",
      "uci": "c5g5"
    },
    "material": "Deux tours"
  },
  {
    "id": "2-6K1/8/8/k7/6Q1/5R2/8/8 w - - 0 1",
    "fen": "6K1/8/8/k7/6Q1/5R2/8/8 w - - 0 1",
    "moves": 2,
    "solution": {
      "from": "f3",
      "to": "b3",
      "san": "Rb3",
      "uci": "f3b3"
    },
    "material": "Dame et tour"
  },
  {
    "id": "2-8/8/6k1/4R3/5Q2/8/8/4K3 w - - 0 1",
    "fen": "8/8/6k1/4R3/5Q2/8/8/4K3 w - - 0 1",
    "moves": 2,
    "solution": {
      "from": "e5",
      "to": "g5",
      "san": "Rg5+",
      "uci": "e5g5"
    },
    "material": "Dame et tour"
  },
  {
    "id": "2-2R5/Q7/5K2/3k4/8/8/8/8 w - - 0 1",
    "fen": "2R5/Q7/5K2/3k4/8/8/8/8 w - - 0 1",
    "moves": 2,
    "solution": {
      "from": "a7",
      "to": "e3",
      "san": "Qe3",
      "uci": "a7e3"
    },
    "material": "Dame et tour"
  },
  {
    "id": "2-7k/8/2Q5/5K2/8/8/8/8 w - - 0 1",
    "fen": "7k/8/2Q5/5K2/8/8/8/8 w - - 0 1",
    "moves": 2,
    "solution": {
      "from": "f5",
      "to": "g6",
      "san": "Kg6",
      "uci": "f5g6"
    },
    "material": "Dame"
  },
  {
    "id": "2-5R2/8/8/8/6R1/7k/1K6/8 w - - 0 1",
    "fen": "5R2/8/8/8/6R1/7k/1K6/8 w - - 0 1",
    "moves": 2,
    "solution": {
      "from": "f8",
      "to": "g8",
      "san": "Rfg8",
      "uci": "f8g8"
    },
    "material": "Deux tours"
  },
  {
    "id": "2-R7/8/7K/5k2/8/6Q1/8/8 w - - 0 1",
    "fen": "R7/8/7K/5k2/8/6Q1/8/8 w - - 0 1",
    "moves": 2,
    "solution": {
      "from": "a8",
      "to": "e8",
      "san": "Re8",
      "uci": "a8e8"
    },
    "material": "Dame et tour"
  },
  {
    "id": "2-4K3/8/8/8/5R2/7R/8/4k3 w - - 0 1",
    "fen": "4K3/8/8/8/5R2/7R/8/4k3 w - - 0 1",
    "moves": 2,
    "solution": {
      "from": "h3",
      "to": "h2",
      "san": "Rh2",
      "uci": "h3h2"
    },
    "material": "Deux tours"
  },
  {
    "id": "3-6k1/8/8/4K3/8/8/8/2Q5 w - - 0 1",
    "fen": "6k1/8/8/4K3/8/8/8/2Q5 w - - 0 1",
    "moves": 3,
    "solution": {
      "from": "e5",
      "to": "f6",
      "san": "Kf6",
      "uci": "e5f6"
    },
    "line": [
      {
        "from": "e5",
        "to": "f6",
        "san": "Kf6",
        "uci": "e5f6"
      },
      {
        "from": "g8",
        "to": "h7",
        "san": "Kh7",
        "uci": "g8h7"
      },
      {
        "from": "c1",
        "to": "c7",
        "san": "Qc7+",
        "uci": "c1c7"
      },
      {
        "from": "h7",
        "to": "g8",
        "san": "Kg8",
        "uci": "h7g8"
      },
      {
        "from": "c7",
        "to": "g7",
        "san": "Qg7#",
        "uci": "c7g7"
      }
    ],
    "material": "Dame"
  },
  {
    "id": "3-k7/8/8/K7/R7/8/8/8 w - - 0 1",
    "fen": "k7/8/8/K7/R7/8/8/8 w - - 0 1",
    "moves": 3,
    "solution": {
      "from": "a5",
      "to": "b6",
      "san": "Kb6+",
      "uci": "a5b6"
    },
    "line": [
      {
        "from": "a5",
        "to": "b6",
        "san": "Kb6+",
        "uci": "a5b6"
      },
      {
        "from": "a8",
        "to": "b8",
        "san": "Kb8",
        "uci": "a8b8"
      },
      {
        "from": "b6",
        "to": "c6",
        "san": "Kc6",
        "uci": "b6c6"
      },
      {
        "from": "b8",
        "to": "c8",
        "san": "Kc8",
        "uci": "b8c8"
      },
      {
        "from": "a4",
        "to": "a8",
        "san": "Ra8#",
        "uci": "a4a8"
      }
    ],
    "material": "Tour"
  },
  {
    "id": "3-8/3K4/7Q/1k6/8/8/4R3/8 w - - 0 1",
    "fen": "8/3K4/7Q/1k6/8/8/4R3/8 w - - 0 1",
    "moves": 3,
    "solution": {
      "from": "h6",
      "to": "c1",
      "san": "Qc1",
      "uci": "h6c1"
    },
    "line": [
      {
        "from": "h6",
        "to": "c1",
        "san": "Qc1",
        "uci": "h6c1"
      },
      {
        "from": "b5",
        "to": "b4",
        "san": "Kb4",
        "uci": "b5b4"
      },
      {
        "from": "e2",
        "to": "b2",
        "san": "Rb2+",
        "uci": "e2b2"
      },
      {
        "from": "b4",
        "to": "a5",
        "san": "Ka5",
        "uci": "b4a5"
      },
      {
        "from": "c1",
        "to": "a1",
        "san": "Qa1#",
        "uci": "c1a1"
      }
    ],
    "material": "Dame et tour"
  },
  {
    "id": "3-8/6k1/8/2K5/8/8/2R2R2/8 w - - 0 1",
    "fen": "8/6k1/8/2K5/8/8/2R2R2/8 w - - 0 1",
    "moves": 3,
    "solution": {
      "from": "c2",
      "to": "c1",
      "san": "Rc1",
      "uci": "c2c1"
    },
    "line": [
      {
        "from": "c2",
        "to": "c1",
        "san": "Rc1",
        "uci": "c2c1"
      },
      {
        "from": "g7",
        "to": "h6",
        "san": "Kh6",
        "uci": "g7h6"
      },
      {
        "from": "c1",
        "to": "g1",
        "san": "Rg1",
        "uci": "c1g1"
      },
      {
        "from": "h6",
        "to": "h5",
        "san": "Kh5",
        "uci": "h6h5"
      },
      {
        "from": "f2",
        "to": "h2",
        "san": "Rh2#",
        "uci": "f2h2"
      }
    ],
    "material": "Deux tours"
  },
  {
    "id": "3-8/3K4/R7/8/6R1/8/8/2k5 w - - 0 1",
    "fen": "8/3K4/R7/8/6R1/8/8/2k5 w - - 0 1",
    "moves": 3,
    "solution": {
      "from": "g4",
      "to": "g2",
      "san": "Rg2",
      "uci": "g4g2"
    },
    "line": [
      {
        "from": "g4",
        "to": "g2",
        "san": "Rg2",
        "uci": "g4g2"
      },
      {
        "from": "c1",
        "to": "b1",
        "san": "Kb1",
        "uci": "c1b1"
      },
      {
        "from": "a6",
        "to": "c6",
        "san": "Rc6",
        "uci": "a6c6"
      },
      {
        "from": "b1",
        "to": "a1",
        "san": "Ka1",
        "uci": "b1a1"
      },
      {
        "from": "c6",
        "to": "c1",
        "san": "Rc1#",
        "uci": "c6c1"
      }
    ],
    "material": "Deux tours"
  },
  {
    "id": "3-8/k7/8/2K2R2/8/8/8/8 w - - 0 1",
    "fen": "8/k7/8/2K2R2/8/8/8/8 w - - 0 1",
    "moves": 3,
    "solution": {
      "from": "c5",
      "to": "c6",
      "san": "Kc6",
      "uci": "c5c6"
    },
    "line": [
      {
        "from": "c5",
        "to": "c6",
        "san": "Kc6",
        "uci": "c5c6"
      },
      {
        "from": "a7",
        "to": "b8",
        "san": "Kb8",
        "uci": "a7b8"
      },
      {
        "from": "f5",
        "to": "a5",
        "san": "Ra5",
        "uci": "f5a5"
      },
      {
        "from": "b8",
        "to": "c8",
        "san": "Kc8",
        "uci": "b8c8"
      },
      {
        "from": "a5",
        "to": "a8",
        "san": "Ra8#",
        "uci": "a5a8"
      }
    ],
    "material": "Tour"
  },
  {
    "id": "4-1k2K3/8/8/8/Q7/8/8/8 w - - 0 1",
    "fen": "1k2K3/8/8/8/Q7/8/8/8 w - - 0 1",
    "moves": 4,
    "solution": {
      "from": "e8",
      "to": "d7",
      "san": "Kd7",
      "uci": "e8d7"
    },
    "line": [
      {
        "from": "e8",
        "to": "d7",
        "san": "Kd7",
        "uci": "e8d7"
      },
      {
        "from": "b8",
        "to": "b7",
        "san": "Kb7",
        "uci": "b8b7"
      },
      {
        "from": "a4",
        "to": "a5",
        "san": "Qa5",
        "uci": "a4a5"
      },
      {
        "from": "b7",
        "to": "b8",
        "san": "Kb8",
        "uci": "b7b8"
      },
      {
        "from": "d7",
        "to": "c6",
        "san": "Kc6",
        "uci": "d7c6"
      },
      {
        "from": "b8",
        "to": "c8",
        "san": "Kc8",
        "uci": "b8c8"
      },
      {
        "from": "a5",
        "to": "a8",
        "san": "Qa8#",
        "uci": "a5a8"
      }
    ],
    "material": "Dame"
  },
  {
    "id": "4-8/8/8/7K/8/8/6k1/2Q5 w - - 0 1",
    "fen": "8/8/8/7K/8/8/6k1/2Q5 w - - 0 1",
    "moves": 4,
    "solution": {
      "from": "h5",
      "to": "g4",
      "san": "Kg4",
      "uci": "h5g4"
    },
    "line": [
      {
        "from": "h5",
        "to": "g4",
        "san": "Kg4",
        "uci": "h5g4"
      },
      {
        "from": "g2",
        "to": "f2",
        "san": "Kf2",
        "uci": "g2f2"
      },
      {
        "from": "c1",
        "to": "d2",
        "san": "Qd2+",
        "uci": "c1d2"
      },
      {
        "from": "f2",
        "to": "g1",
        "san": "Kg1",
        "uci": "f2g1"
      },
      {
        "from": "g4",
        "to": "f3",
        "san": "Kf3",
        "uci": "g4f3"
      },
      {
        "from": "g1",
        "to": "h1",
        "san": "Kh1",
        "uci": "g1h1"
      },
      {
        "from": "d2",
        "to": "g2",
        "san": "Qg2#",
        "uci": "d2g2"
      }
    ],
    "material": "Dame"
  },
  {
    "id": "4-8/8/8/4K3/1k6/8/8/5Q2 w - - 0 1",
    "fen": "8/8/8/4K3/1k6/8/8/5Q2 w - - 0 1",
    "moves": 4,
    "solution": {
      "from": "e5",
      "to": "d4",
      "san": "Kd4",
      "uci": "e5d4"
    },
    "line": [
      {
        "from": "e5",
        "to": "d4",
        "san": "Kd4",
        "uci": "e5d4"
      },
      {
        "from": "b4",
        "to": "a5",
        "san": "Ka5",
        "uci": "b4a5"
      },
      {
        "from": "d4",
        "to": "c5",
        "san": "Kc5",
        "uci": "d4c5"
      },
      {
        "from": "a5",
        "to": "a4",
        "san": "Ka4",
        "uci": "a5a4"
      },
      {
        "from": "f1",
        "to": "h3",
        "san": "Qh3",
        "uci": "f1h3"
      },
      {
        "from": "a4",
        "to": "a5",
        "san": "Ka5",
        "uci": "a4a5"
      },
      {
        "from": "h3",
        "to": "a3",
        "san": "Qa3#",
        "uci": "h3a3"
      }
    ],
    "material": "Dame"
  },
  {
    "id": "4-8/8/8/7k/8/8/6K1/6Q1 w - - 0 1",
    "fen": "8/8/8/7k/8/8/6K1/6Q1 w - - 0 1",
    "moves": 4,
    "solution": {
      "from": "g2",
      "to": "f3",
      "san": "Kf3",
      "uci": "g2f3"
    },
    "line": [
      {
        "from": "g2",
        "to": "f3",
        "san": "Kf3",
        "uci": "g2f3"
      },
      {
        "from": "h5",
        "to": "h6",
        "san": "Kh6",
        "uci": "h5h6"
      },
      {
        "from": "g1",
        "to": "g8",
        "san": "Qg8",
        "uci": "g1g8"
      },
      {
        "from": "h6",
        "to": "h5",
        "san": "Kh5",
        "uci": "h6h5"
      },
      {
        "from": "g8",
        "to": "g7",
        "san": "Qg7",
        "uci": "g8g7"
      },
      {
        "from": "h5",
        "to": "h4",
        "san": "Kh4",
        "uci": "h5h4"
      },
      {
        "from": "g7",
        "to": "h6",
        "san": "Qh6#",
        "uci": "g7h6"
      }
    ],
    "material": "Dame"
  },
  {
    "id": "4-8/8/8/8/8/KQ6/8/2k5 w - - 0 1",
    "fen": "8/8/8/8/8/KQ6/8/2k5 w - - 0 1",
    "moves": 4,
    "solution": {
      "from": "b3",
      "to": "d5",
      "san": "Qd5",
      "uci": "b3d5"
    },
    "line": [
      {
        "from": "b3",
        "to": "d5",
        "san": "Qd5",
        "uci": "b3d5"
      },
      {
        "from": "c1",
        "to": "c2",
        "san": "Kc2",
        "uci": "c1c2"
      },
      {
        "from": "d5",
        "to": "d4",
        "san": "Qd4",
        "uci": "d5d4"
      },
      {
        "from": "c2",
        "to": "c1",
        "san": "Kc1",
        "uci": "c2c1"
      },
      {
        "from": "a3",
        "to": "b3",
        "san": "Kb3",
        "uci": "a3b3"
      },
      {
        "from": "c1",
        "to": "b1",
        "san": "Kb1",
        "uci": "c1b1"
      },
      {
        "from": "d4",
        "to": "b2",
        "san": "Qb2#",
        "uci": "d4b2"
      }
    ],
    "material": "Dame"
  },
  {
    "id": "4-8/7k/8/8/6K1/5Q2/8/8 w - - 0 1",
    "fen": "8/7k/8/8/6K1/5Q2/8/8 w - - 0 1",
    "moves": 4,
    "solution": {
      "from": "f3",
      "to": "f8",
      "san": "Qf8",
      "uci": "f3f8"
    },
    "line": [
      {
        "from": "f3",
        "to": "f8",
        "san": "Qf8",
        "uci": "f3f8"
      },
      {
        "from": "h7",
        "to": "g6",
        "san": "Kg6",
        "uci": "h7g6"
      },
      {
        "from": "f8",
        "to": "e7",
        "san": "Qe7",
        "uci": "f8e7"
      },
      {
        "from": "g6",
        "to": "h6",
        "san": "Kh6",
        "uci": "g6h6"
      },
      {
        "from": "g4",
        "to": "f5",
        "san": "Kf5",
        "uci": "g4f5"
      },
      {
        "from": "h6",
        "to": "h5",
        "san": "Kh5",
        "uci": "h6h5"
      },
      {
        "from": "e7",
        "to": "g5",
        "san": "Qg5#",
        "uci": "e7g5"
      }
    ],
    "material": "Dame"
  }
];
