"use client";

import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function VehicleCalibrationChart({
  data,
}: {
  data: Array<{ v: number; out: number }>;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data}>
        <XAxis dataKey="v" fontSize={10} />
        <YAxis fontSize={10} />
        <Tooltip />
        <Line type="monotone" dataKey="out" stroke="#1D4ED8" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
