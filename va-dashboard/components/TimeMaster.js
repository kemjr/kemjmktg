'use client';
import { PageHead } from './ui.js';
import TimeLog from './TimeLog.js';
export default function TimeMaster() {
  return (<><PageHead icon="🗂️" title="Time Tracking - Master" sub="Every VA's clock-ins and clock-outs in one table (America/New_York). Edit or fix entries, filter and export." /><TimeLog admin /></>);
}
