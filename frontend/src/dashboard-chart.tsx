import {
  ResponsiveContainer,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";
import type { Trends } from "./api";
const shortDate = (value: string) =>
  new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
export default function DashboardChart({
  buckets,
}: {
  buckets: Trends["buckets"];
}) {
  return (
    <ResponsiveContainer width="100%" height={212}>
      <BarChart
        data={buckets}
        barGap={3}
        margin={{ top: 12, right: 4, bottom: 0, left: -24 }}
      >
        <CartesianGrid
          stroke="rgba(74,49,33,.13)"
          vertical={false}
          strokeDasharray="3 4"
        />
        <XAxis
          dataKey="date"
          tickFormatter={shortDate}
          tick={{ fontSize: 10, fill: "#6b5b51" }}
          tickLine={false}
          axisLine={false}
          minTickGap={16}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fontSize: 10, fill: "#6b5b51" }}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip
          labelFormatter={(label) => shortDate(String(label))}
          contentStyle={{
            background: "#fffaf5",
            border: "1px solid #d8c6b6",
            borderRadius: 12,
            boxShadow: "0 12px 30px #23150e26",
            fontSize: 12,
          }}
        />
        <Legend
          wrapperStyle={{ fontSize: 11, paddingTop: 4 }}
          iconType="circle"
          iconSize={7}
        />
        <Bar
          dataKey="acceptedCampaignMessages"
          name="Accepted campaign sends"
          fill="#09644F"
          radius={[5, 5, 0, 0]}
          maxBarSize={18}
        />
        <Bar
          dataKey="uniqueRespondingCustomers"
          name="Responding customers"
          fill="#bb9b81"
          radius={[5, 5, 0, 0]}
          maxBarSize={18}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
