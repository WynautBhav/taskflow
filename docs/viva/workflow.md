# Viva: workflow features (command palette, dependencies, automation rules)

**1. How does `$text` scoring differ from a regex, and why do you use both?**
A text index splits words, stems them and scores each hit by field weight (title 10, labels 5, description 1), so a title match beats a description match. A regex only says yes or no and cannot rank. The index cannot match half a word, so when it finds few results a prefix regex fills the list ("logi" finds "login"), scored on the same weights.

**2. Why is board membership checked inside the search query itself?**
The query is `board: { $in: myBoardIds }` plus `$text`. If we searched everything and filtered afterwards, a bug in the filter would leak other teams' tasks, and a person removed from a board would still match for a while. With the filter in the query, a task from a board you are not on can never leave the database. There is a test for it.

**3. Prove your cycle check terminates. What does it cost?**
Giving task T the blockers B means a loop exists only if T can already be reached from some B by following "is blocked by". The search is a depth-first walk with a visited set, so every task is expanded at most once and the walk ends: O(tasks + links). It is iterative, so a chain of 20,000 tasks cannot overflow the stack. A loop answers 409 with the path (A → C → B → A).

**4. How is the critical path found, and what are its weights?**
Sort the tasks so blockers come first (Kahn's algorithm). In that order, the best cost to finish a task is its own weight plus the largest cost among its blockers. The most expensive end task, followed back, is the critical path: O(tasks + links) on a DAG. Weight is the board's median cycle time (1 day until something has finished). Finished tasks weigh 0 and are left out.

**5. How do you stop rule A and rule B looping, and why a bus instead of calling rules from controllers?**
Every event carries a depth: 0 for a person's action, +1 for each automation hop. Rules only fire on depth 0, so what a rule does never starts another rule: A moves the card, B does not fire. Controllers just announce what happened on the bus; the rule engine, the flow ledger and the unblock notifications subscribe, so none of them needs to be edited into the controllers, and a failing rule never fails the person's request.
