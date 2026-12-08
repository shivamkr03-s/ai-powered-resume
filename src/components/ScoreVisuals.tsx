import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ResumeAnalysisRecord } from '../types/placeiq.ts';

export const CircularScoreGauge: React.FC<{ score: number; label?: string }> = ({
  score,
  label = 'Overall Score',
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const tone =
    clamped >= 80
      ? { stroke: '#2563EB', text: 'text-blue-600 dark:text-blue-400', verdict: 'Strong Shortlist Fit' }
      : clamped >= 65
        ? { stroke: '#D97706', text: 'text-amber-600 dark:text-amber-400', verdict: 'Needs Targeted Polish' }
        : { stroke: '#DC2626', text: 'text-red-600 dark:text-red-400', verdict: 'High ATS Risk' };

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative h-36 w-36 flex items-center justify-center">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 132 132" aria-hidden="true">
          <circle
            cx="66"
            cy="66"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="10"
            className="text-slate-200 dark:text-slate-800"
          />
          <circle
            cx="66"
            cy="66"
            r={radius}
            fill="none"
            stroke={tone.stroke}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-700 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`text-3xl font-display font-bold tabular-nums ${tone.text}`}>
            {clamped}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">/ 100</span>
        </div>
      </div>
      <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">{label}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">{tone.verdict}</p>
    </div>
  );
};

export const CategoryRadarChart: React.FC<{ analysis: ResumeAnalysisRecord }> = ({ analysis }) => {
  const data = [
    { category: 'ATS', score: analysis.atsScore },
    { category: 'Content', score: analysis.contentScore },
    { category: 'Formatting', score: analysis.formattingScore },
    { category: 'Keywords', score: analysis.keywordScore },
    { category: 'Impact', score: analysis.impactScore },
    { category: 'Grammar', score: analysis.grammarScore },
  ];

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} cx="50%" cy="50%" outerRadius="72%">
          <PolarGrid stroke="#94a3b8" strokeOpacity={0.25} />
          <PolarAngleAxis
            dataKey="category"
            tick={{ fill: '#64748b', fontSize: 12, fontWeight: 500 }}
          />
          <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
          <Radar
            name="Score"
            dataKey="score"
            stroke="#4f46e5"
            fill="#4f46e5"
            fillOpacity={0.22}
            strokeWidth={2}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              borderColor: '#334155',
              color: '#f8fafc',
              borderRadius: '8px',
              fontSize: '12px',
            }}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const VersionProgressChart: React.FC<{
  history: { label: string; score: number; ats: number }[];
}> = ({ history }) => {
  if (history.length === 0) return null;

  return (
    <div className="h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={history} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
          <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 12 }} />
          <YAxis domain={[40, 100]} tick={{ fill: '#64748b', fontSize: 12 }} />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              borderColor: '#334155',
              color: '#f8fafc',
              borderRadius: '8px',
              fontSize: '12px',
            }}
          />
          <Area
            type="monotone"
            dataKey="score"
            name="Overall Score"
            stroke="#2563eb"
            fill="#2563eb"
            fillOpacity={0.14}
            strokeWidth={2}
          />
          <Area
            type="monotone"
            dataKey="ats"
            name="ATS Score"
            stroke="#4f46e5"
            fill="none"
            strokeWidth={2}
            strokeDasharray="4 4"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};
