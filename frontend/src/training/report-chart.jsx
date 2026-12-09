import React from "react";
import { LearningConfigProvider } from "../components/antd.jsx";
import { renderComponent } from "../components/view.jsx";

function ReportTrend({ trend }) {
  const width = 720, height = 260;
  const margin = { top: 24, right: 18, bottom: 42, left: 42 };
  const days = trend;
  const maxValue = Math.max(1, ...days.map((day) => day.total));
  const step = Math.max(1, Math.ceil(maxValue / 4));
  const upper = step * 4;
  const plotHeight = height - margin.bottom - margin.top;
  const plotWidth = width - margin.left - margin.right;
  const y = (value) => height - margin.bottom - (value / upper) * plotHeight;
  const ticks = [0, step, step * 2, step * 3, upper];
  const groupWidth = plotWidth / days.length;
  const barWidth = Math.min(days.length < 4 ? 26 : 10, groupWidth * 0.36);

  return (
    <LearningConfigProvider>
      <div className="report-chart-canvas">
        <svg className="report-trend-svg" viewBox={`0 0 ${width} ${height}`} role="img"
          aria-label="最近练习日完成作答和答对题数">
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={margin.left} x2={width - margin.right} y1={y(tick)} y2={y(tick)}
                stroke="#f0f0f0" />
              <text x={margin.left - 8} y={y(tick) + 4} textAnchor="end"
                fill="#8c8c8c" fontSize="11">{tick}</text>
            </g>
          ))}
          {days.map((day) => {
            const start = margin.left + days.indexOf(day) * groupWidth + (groupWidth - barWidth * 2 - 4) / 2;
            return (
              <g key={day.date}>
                <title>{day.date} · 作答 {day.total} 次，答对 {day.correct} 次，正确率 {day.total ? Math.round(day.correct / day.total * 100) + "%" : "—"}</title>
                <rect x={margin.left + days.indexOf(day) * groupWidth} y={margin.top} width={groupWidth} height={plotHeight} fill="transparent" />
                <rect x={start} y={y(day.total)} width={barWidth}
                  height={y(0) - y(day.total)} rx="3" fill="#1677ff">
                  
                </rect>
                <rect x={start + barWidth + 4} y={y(day.correct)} width={barWidth}
                  height={y(0) - y(day.correct)} rx="3" fill="#298276">
                  
                </rect>
                {days.length < 8 && <text x={margin.left + days.indexOf(day) * groupWidth + groupWidth / 2}
                  y={Math.max(margin.top - 6, y(Math.max(day.total, day.correct)) - 5)}
                  textAnchor="middle" fill="#595959" fontSize="11">
                  {day.total} / {day.correct}
                </text>}
                {(days.length < 12 || days.indexOf(day) % Math.ceil(days.length / 8) === 0) &&
                  <text x={margin.left + days.indexOf(day) * groupWidth + groupWidth / 2} y={height - 14}
                    textAnchor="middle" fill="#8c8c8c" fontSize="10">{day.date.slice(5)}</text>}
              </g>
            );
          })}
        </svg>
        <div className="report-trend-legend"><span><i />完成作答</span><span><i />答对</span></div>
        {days.length < 4 && <div className="report-trend-values">
          {days.map((day) => <span key={day.date}>{day.date} · 完成 {day.total} 题，答对 {day.correct} 题</span>)}
        </div>}
      </div>
    </LearningConfigProvider>
  );
}

export function renderReportTrend(target, trend) {
  renderComponent(target, <ReportTrend trend={trend} />);
}
