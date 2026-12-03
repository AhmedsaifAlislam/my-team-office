"use client";

const SPRITE = [
  "................",
  ".....hhhhhh.....",
  "....hhhhhhhh....",
  "....hssssssh....",
  "....ssssssss....",
  "....ssessess....",
  "....ssssssss....",
  ".....ssssss.....",
  "......ssss......",
  "...cccccccccc...",
  "..cccccccccccc..",
  "..cccccccccccc..",
  "..sccccccccccs..",
  "..sccccccccccs..",
  "..s.cccccccc.s..",
  "....cccccccc....",
  "....dd....dd....",
  "....dd....dd....",
];

const PALETTE: Record<string, string> = {
  h: "#1d2430",
  s: "#e6b78e",
  e: "#241a14",
  d: "#1b2534",
};

export function PixelAgent({
  color,
  accessory,
  size = 96,
  className = "",
}: {
  color: string;
  accessory?: "headset" | "cap" | null;
  size?: number;
  className?: string;
}) {
  const pixel = 4;
  const width = 16 * pixel;
  const height = 18 * pixel;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={size}
      height={(size * height) / width}
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      {SPRITE.map((row, y) =>
        row.split("").map((cell, x) => {
          if (cell === ".") return null;
          const fill = cell === "c" ? color : PALETTE[cell];
          return (
            <rect
              key={`${x}-${y}`}
              x={x * pixel}
              y={y * pixel}
              width={pixel}
              height={pixel}
              fill={fill}
            />
          );
        }),
      )}

      {accessory === "headset" ? (
        <>
          <rect x={3 * pixel} y={3 * pixel} width={pixel} height={5 * pixel} fill="#5ee7f2" />
          <rect x={12 * pixel} y={3 * pixel} width={pixel} height={5 * pixel} fill="#5ee7f2" />
          <rect x={3 * pixel} y={2 * pixel} width={10 * pixel} height={pixel} fill="#5ee7f2" />
          <rect x={12 * pixel} y={8 * pixel} width={2 * pixel} height={pixel} fill="#5ee7f2" />
          <rect x={13 * pixel} y={9 * pixel} width={pixel} height={2 * pixel} fill="#3aa8b3" />
        </>
      ) : null}

      {accessory === "cap" ? (
        <>
          <rect x={4 * pixel} y={2 * pixel} width={8 * pixel} height={2 * pixel} fill="#5ef2a0" />
          <rect x={3 * pixel} y={4 * pixel} width={10 * pixel} height={pixel} fill="#3ecf85" />
        </>
      ) : null}
    </svg>
  );
}
