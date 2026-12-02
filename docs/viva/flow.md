# Viva notes: flow analytics (F1 to F4)

Five likely questions, with short answers in plain words.

**1. Why is the flow history a separate collection and not the Activity log?**
Activity stores column *names* in free text ("moved from To do to Review"). Rename a column and the old rows no longer match anything, and there is no index for "everything on this board between two dates". The ledger (`Transition`) stores column *ids*, only ever gets rows added, and is indexed on `{board, at}`. That makes replay exact (the column at any moment is the last row at or before it) and makes every metric a simple scan. Tasks created before the ledger existed have no rows, so replay falls back to the old estimate for those and says so on screen.

**2. How does the width of a band in the cumulative flow diagram relate to work in progress and cycle time?**
The band for a column at a given day is the number of tasks sitting in it that day, so the "In progress" band *is* WIP. Little's Law links the three: average WIP = throughput x average cycle time. If the band widens while the Done line keeps the same slope, throughput is flat, so each task is waiting longer: cycle time is going up. A flat, even band means the team is finishing about as fast as it starts.

**3. Why 10,000 trials, and why can we treat days as independent? What breaks the forecast?**
Each trial draws random past days (with replacement) until the remaining tasks are done. With 10,000 trials the answer is stable: on a sample board, 60 different random seeds gave the identical 50/85/95% days, so more trials would only cost time. Independence is an assumption: we treat every day as a draw from the same bag, which ignores weekends, a sudden change in team size and tasks that are not all the same size. The forecast breaks when the future does not look like the last 30 days (a holiday, a new teammate, a big task). It also refuses to run until there are 10 finished tasks across 5 days, because fewer than that is a guess dressed as a number. The seed is derived from the board and the question, so the same question gives the same answer, and the tests compare the simulation with the exact probability worked out by hand.

**4. Why does the card dot compare age with a percentile of past cycle times and not with the due date?**
A due date is a wish, set before the work is understood. The 85th percentile of cycle times is evidence: "85% of the tasks on this board finished within 5.1 days." A started task older than that is already unusual for this team, even if its due date is far off, so we can act early. It only turns red once at least 5 tasks have finished, because a percentile of two tasks means nothing.

**5. How is the cumulative flow computed, and what went wrong on the way?**
One aggregation: each ledger row becomes +1 for the column it enters and -1 for the column it leaves, summed per day and column. `$densify` adds the days where nothing moved, then `$setWindowFields` keeps a running total per column, which is the band height. The result is cached for 60 seconds under `board:<id>:flow:...` and cleared on every task write (the response says `X-Cache: HIT` or `MISS`). One real bug: summing `{ $ifNull: ['$delta', 0] }` inside the window gave wrong totals on the days `$densify` made up (MongoDB 8.2), found by a test with a hand-made series. The fix is to turn the missing value into 0 first, then sum the plain field.
