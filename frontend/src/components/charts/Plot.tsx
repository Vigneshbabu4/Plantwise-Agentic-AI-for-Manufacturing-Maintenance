import {
  ResponsiveContainer,
  AreaChart,
  Area,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Row } from "../../services/common";
const colors = ["#1D4ED8", "#F97316", "#16A34A", "#D97706", "#102A43"];
export function Plot({
  rows,
  field,
  ring = false,
  unit = "",
}: {
  rows: Row[];
  field?: string;
  ring?: boolean;
  unit?: string;
}) {
  if (!rows.length) return <p>No observations in this period</p>;
  const color = (s: string) =>
    (
      ({
        High: "#DC2626",
        Review: "#F97316",
        "Check data": "#D97706",
        Stable: "#16A34A",
        Low: "#16A34A",
        Medium: "#D97706",
      }) as Row
    )[s] || colors[0];
  const total = rows.reduce((n, x) => n + x.value, 0);
  if (ring)
    return (
      <div className="donut">
        <div>
          <ResponsiveContainer width="100%" height={182}>
            <PieChart>
              <Pie
                data={rows}
                innerRadius="70%"
                outerRadius="94%"
                dataKey="value"
                nameKey="label"
                startAngle={90}
                endAngle={-270}
                paddingAngle={2}
                isAnimationActive={false}
              >
                {rows.map((x) => (
                  <Cell key={x.label} fill={color(x.label)} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <b>
            {total}
            <small>Machines</small>
          </b>
        </div>
        <aside>
          {rows.map((x) => (
            <div key={x.label}>
              <i style={{ background: color(x.label) }} />
              {x.label}
              <strong>{x.value}</strong>
            </div>
          ))}
        </aside>
      </div>
    );
  const Chart = field ? AreaChart : BarChart;
  const stroke = field?.startsWith("Vibration") ? colors[1] : colors[0];
  return (
    <ResponsiveContainer width="100%" height={207}>
      <Chart data={rows} margin={{ top: 12, right: 14, left: 0, bottom: 2 }}>
        <CartesianGrid
          vertical={false}
          stroke="#e2e8f0"
          strokeDasharray="4 4"
        />
        <XAxis
          dataKey={field ? "day" : "label"}
          tickFormatter={(x) =>
            x.length > 10
              ? x.slice(11)
              : x.length === 10
                ? x.slice(5)
                : /^P[A-C]$/.test(x)
                  ? "Plant " + x[1]
                  : x
          }
          minTickGap={24}
          axisLine={false}
          tickLine={false}
          dy={6}
        />
        <YAxis
          domain={field ? ["auto", "auto"] : [0, "auto"]}
          width={54}
          tickLine={false}
          axisLine={false}
          tickFormatter={(n) => (n >= 1000 ? n / 1000 + "k" : n)}
        />
        <Tooltip />
        {field ? (
          <Area
            type="linear"
            dataKey={field}
            stroke={stroke}
            fill={stroke}
            fillOpacity={0.08}
            strokeWidth={2}
            isAnimationActive={false}
          />
        ) : (
          <Bar
            dataKey="value"
            name={unit || "Count"}
            fill={colors[0]}
            maxBarSize={46}
            radius={[5, 5, 0, 0]}
            isAnimationActive={false}
          />
        )}
      </Chart>
    </ResponsiveContainer>
  );
}
