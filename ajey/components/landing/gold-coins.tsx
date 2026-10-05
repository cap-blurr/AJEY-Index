import { cssVars } from "./ui";
import s from "./gold-coins.module.css";

// [x %, y % of the stage, size in vw, layer (1 = front)]. Kept clear of the headline area (upper right).
const COINS: [number, number, number, 1 | 2 | 3][] = [
  [6, 14, 3.4, 1], [15, 80, 4.6, 1], [27, 44, 2.4, 2], [37, 88, 3.6, 1],
  [44, 20, 2.2, 3], [48, 62, 2.8, 2], [57, 92, 4.8, 1], [66, 62, 2.6, 3],
  [71, 54, 2.2, 3], [79, 84, 3.4, 2], [88, 52, 2.8, 2], [94, 70, 4.2, 1],
  [3, 50, 2.6, 2], [31, 7, 2, 3], [52, 40, 1.8, 3], [97, 30, 2.2, 3],
];

export default function GoldCoins() {
  return (
    <div className={s.coins} aria-hidden="true">
      {COINS.map(([x, y, size, layer], i) => (
        <span key={i} className={s.coin} data-coin data-layer={layer} style={cssVars({ "--x": x, "--y": y, "--s": size })} />
      ))}
    </div>
  );
}
