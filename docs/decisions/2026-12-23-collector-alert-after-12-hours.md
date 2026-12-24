# Collector alert after 12 hours

## Status

Accepted on 2026-12-23 by the project owner. It replaces the 3 h of [Safeguards (#236)](https://github.com/prumod/prumod/issues/236#issuecomment-6727314558).

## Context

The collector is scheduled every hour, but GitHub starts it much later. From 11 to 22 December 2026 there were 36 gaps between scheduled runs, with a minimum of 2.8 h. Seven gaps were longer than 12 h, up to 21.8 h, and all seven began before 16 December. From the afternoon of 16 December the longest was 10 h. The feed lists only the current day, so a day without a run is lost.

## Considered options

- **3 h:** almost every gap would alert, so the alert would be ignored.
- **12 h:** no false alert at the pace since 16 December, and time to start a run by hand on the same day.
- **24 h:** no false alert even at the slowest pace, but the alert can arrive after the day is lost. The independent review preferred it.

## Decision

Alert 12 h after the last good run. A run that fails still alerts at once through `/fail`. [Monitor the scheduled jobs](../how-to/monitor-scheduled-jobs.md) states the current rule.

## Reconsider when

GitHub's gaps pass 12 h again, or something other than GitHub's schedule starts the collector.
