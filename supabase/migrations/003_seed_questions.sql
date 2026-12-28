-- ============================================================================
-- THE UPSIDE DOWN DEBUG — 003: Sample Questions Seed Data
-- Stage 1 ("The Flickering Signal"): 10 Debugging MCQs (C & Python)
-- Stage 2 ("Cracks in the Lab"): 4 Short Programs (2 C, 2 Python, 1-2 bugs)
-- Stage 3 ("Into the Upside Down"): 4 Heavy Programs (2 C, 2 Python, multi-bug)
-- Safe to re-run: deletes nothing if questions already exist (idempotent).
-- ============================================================================

DO $$
DECLARE
  v_qid uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.questions) THEN
    RAISE NOTICE 'Questions table already contains rows; skipping seed.';
    RETURN;
  END IF;

  -- ==========================================================================
  -- STAGE 1: THE FLICKERING SIGNAL (10 MCQs — 30s each, 10 marks each)
  -- ==========================================================================

  -- Q1 (Python)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, options, difficulty, marks, time_limit_seconds)
  VALUES (
    1, 1, 'Mutable Default Trap',
    'What will be printed when this Python function is called twice?',
    'python',
    E'def log_signal(freq, readings=[]):\n    readings.append(freq)\n    return readings\n\nprint(log_signal(11))\nprint(log_signal(42))',
    '["[11] then [42]", "[11] then [11, 42]", "TypeError at runtime", "[11] then [42, 11]"]'::jsonb,
    'easy', 10, 30
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_option_index, explanation)
  VALUES (v_qid, 1, 'Default mutable arguments are evaluated once at function definition time, so `readings` persists across calls.');

  -- Q2 (C)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, options, difficulty, marks, time_limit_seconds)
  VALUES (
    1, 2, 'Assignment in Condition',
    'What is the output of this C snippet?',
    'c',
    E'#include <stdio.h>\nint main() {\n    int portal = 0;\n    if (portal = 1) {\n        printf("OPEN");\n    } else {\n        printf("SEALED");\n    }\n    return 0;\n}',
    '["SEALED", "OPEN", "Compile error", "Undefined behavior"]'::jsonb,
    'easy', 10, 30
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_option_index, explanation)
  VALUES (v_qid, 1, '`=` is assignment, not comparison (`==`). It assigns 1 to `portal`, evaluates to truthy (1), and prints OPEN.');

  -- Q3 (Python)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, options, difficulty, marks, time_limit_seconds)
  VALUES (
    1, 3, 'Off-by-One Loop',
    'Why does this function crash with an IndexError?',
    'python',
    E'def find_max(nums):\n    best = nums[0]\n    for i in range(1, len(nums) + 1):\n        if nums[i] > best:\n            best = nums[i]\n    return best\n\nfind_max([3, 9, 4])',
    '["best should start at 0", "range upper bound should be len(nums)", "Comparison operator is reversed", "len() returns a string"]'::jsonb,
    'easy', 10, 30
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_option_index, explanation)
  VALUES (v_qid, 1, '`range(1, len(nums) + 1)` accesses index `len(nums)` (3), which is out of bounds for a 3-element list.');

  -- Q4 (C)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, options, difficulty, marks, time_limit_seconds)
  VALUES (
    1, 4, 'Integer Division Ghost',
    'What does this C code print?',
    'c',
    E'#include <stdio.h>\nint main() {\n    float ratio = 5 / 2;\n    printf("%.1f", ratio);\n    return 0;\n}',
    '["2.5", "2.0", "3.0", "Compile error"]'::jsonb,
    'easy', 10, 30
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_option_index, explanation)
  VALUES (v_qid, 1, '`5 / 2` performs integer division first yielding `2`, which is then widened to `2.0f`.');

  -- Q5 (Python)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, options, difficulty, marks, time_limit_seconds)
  VALUES (
    1, 5, 'Late Binding Closures',
    'What does `[f() for f in funcs]` evaluate to?',
    'python',
    E'funcs = [lambda: i for i in range(3)]\nprint([f() for f in funcs])',
    '["[0, 1, 2]", "[2, 2, 2]", "[0, 0, 0]", "[3, 3, 3]"]'::jsonb,
    'medium', 10, 30
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_option_index, explanation)
  VALUES (v_qid, 1, 'Lambdas capture the loop variable `i` by reference; after the loop finishes, `i` is 2 for all three.');

  -- Q6 (C)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, options, difficulty, marks, time_limit_seconds)
  VALUES (
    1, 6, 'Semicolon After For-Loop',
    'How many times is `printf` executed?',
    'c',
    E'#include <stdio.h>\nint main() {\n    int i;\n    for (i = 0; i < 5; i++);\n    {\n        printf("%d ", i);\n    }\n    return 0;\n}',
    '["5 times (0 1 2 3 4)", "0 times", "1 time (prints 5)", "Infinite loop"]'::jsonb,
    'easy', 10, 30
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_option_index, explanation)
  VALUES (v_qid, 2, 'The stray semicolon terminates the for-loop immediately. The following block runs once with `i == 5`.');

  -- Q7 (Python)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, options, difficulty, marks, time_limit_seconds)
  VALUES (
    1, 7, 'Shallow List Multiplication',
    'What does this code print?',
    'python',
    E'grid = [[0] * 2] * 2\ngrid[0][1] = 9\nprint(grid)',
    '["[[0, 9], [0, 0]]", "[[0, 9], [0, 9]]", "[[9, 0], [0, 0]]", "TypeError"]'::jsonb,
    'medium', 10, 30
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_option_index, explanation)
  VALUES (v_qid, 1, 'Multiplying a list of lists copies references to the same inner list, so mutating row 0 mutates row 1.');

  -- Q8 (C)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, options, difficulty, marks, time_limit_seconds)
  VALUES (
    1, 8, 'Missing Null Terminator Room',
    'What is the critical bug in this C string copy?',
    'c',
    E'char src[] = "LAB";\nchar dst[3];\nstrcpy(dst, src);',
    '["strcpy does not support uppercase", "dst needs size 4 to hold the null terminator ''\\0''", "src must be declared as const", "dst must use malloc"]'::jsonb,
    'medium', 10, 30
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_option_index, explanation)
  VALUES (v_qid, 1, '"LAB" requires 4 bytes including ''\0''. Writing into `char dst[3]` causes a 1-byte buffer overflow.');

  -- Q9 (Python)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, options, difficulty, marks, time_limit_seconds)
  VALUES (
    1, 9, 'UnboundLocalError Mystery',
    'What happens when `ping()` runs?',
    'python',
    E'count = 10\ndef ping():\n    count += 1\n    return count\n\nprint(ping())',
    '["Prints 11", "Prints 10", "Raises UnboundLocalError", "Raises NameError"]'::jsonb,
    'medium', 10, 30
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_option_index, explanation)
  VALUES (v_qid, 2, 'Assigning to `count` (`+=`) makes it local to `ping()`, so reading it before local assignment raises UnboundLocalError. Needs `global count`.');

  -- Q10 (C)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, options, difficulty, marks, time_limit_seconds)
  VALUES (
    1, 10, 'Dangling Pointer Escape',
    'What is wrong with returning `buf` from `make_code()`?',
    'c',
    E'char* make_code() {\n    char buf[10] = "HNL-1983";\n    return buf;\n}',
    '["Array size 10 is too small", "Returns address of a local stack variable destroyed on return", "String literals must use single quotes", "Function return type must be void*"]'::jsonb,
    'hard', 10, 30
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_option_index, explanation)
  VALUES (v_qid, 1, '`buf` lives on the stack frame of `make_code()`. Returning its pointer leaves a dangling pointer and undefined behavior.');

  -- ==========================================================================
  -- STAGE 2: CRACKS IN THE LAB (4 Small-Error Programs: 2 Python, 2 C)
  -- ==========================================================================

  -- Stage 2 Q1 (Python)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, bug_count, difficulty, marks)
  VALUES (
    2, 1, 'Palindrome Sensor Check',
    'This function should return True if a string is a palindrome ignoring spaces and letter case, and False otherwise. Fix the 2 bugs preventing it from working correctly.',
    'python',
    E'def is_palindrome(text):\n    cleaned = text.replace(" ", "").lower\n    left = 0\n    right = len(cleaned)\n    while left < right:\n        if cleaned[left] != cleaned[right]:\n            return False\n        left += 1\n        right -= 1\n    return True\n\nprint(is_palindrome("Never Odd Or Even"))  # Expected: True\nprint(is_palindrome("Hawkins Lab"))        # Expected: False',
    2, 'easy', 20
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_solution, explanation)
  VALUES (
    v_qid,
    E'def is_palindrome(text):\n    cleaned = text.replace(" ", "").lower()\n    left = 0\n    right = len(cleaned) - 1\n    while left < right:\n        if cleaned[left] != cleaned[right]:\n            return False\n        left += 1\n        right -= 1\n    return True\n\nprint(is_palindrome("Never Odd Or Even"))  # Expected: True\nprint(is_palindrome("Hawkins Lab"))        # Expected: False',
    'Bug 1 (10 pts): `.lower` missing parentheses `()` — assigns method object instead of string. Bug 2 (10 pts): `right = len(cleaned)` causes IndexError; should be `len(cleaned) - 1`.'
  );

  -- Stage 2 Q2 (C)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, bug_count, difficulty, marks)
  VALUES (
    2, 2, 'Average Voltage Reader',
    'The program below reads 5 voltage readings and prints their average rounded to 2 decimal places. Fix the 2 bugs so it outputs the exact floating-point average (3.50 for the sample array).',
    'c',
    E'#include <stdio.h>\n\nint main() {\n    int readings[5] = {2, 3, 4, 4, 4.5};\n    int sum = 0;\n    int n = 5;\n\n    for (int i = 0; i <= n; i++) {\n        sum += readings[i];\n    }\n\n    float avg = sum / n;\n    printf("Average: %.2f\\n", avg);\n    return 0;\n}',
    2, 'easy', 20
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_solution, explanation)
  VALUES (
    v_qid,
    E'#include <stdio.h>\n\nint main() {\n    float readings[5] = {2, 3, 4, 4, 4.5f};\n    float sum = 0.0f;\n    int n = 5;\n\n    for (int i = 0; i < n; i++) {\n        sum += readings[i];\n    }\n\n    float avg = sum / n;\n    printf("Average: %.2f\\n", avg);\n    return 0;\n}',
    'Bug 1 (10 pts): Array & sum should be float/double to avoid truncating 4.5 (and integer division `sum / n` truncates result). Bug 2 (10 pts): Loop condition `i <= n` reads out of bounds at `readings[5]`; should be `i < n`. (Total = 17.5 / 5 = 3.50.)'
  );

  -- Stage 2 Q3 (Python)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, bug_count, difficulty, marks)
  VALUES (
    2, 3, 'Unique Frequency Counter',
    'This function should count how many times each word appears in a sentence and return the dictionary. Fix the 2 bugs in the loop.',
    'python',
    E'def count_words(sentence):\n    counts = {}\n    for word in sentence.split(" "):\n        word = word.lower()\n        if word in counts:\n            counts[word] =+ 1\n        else:\n            counts[word] = 0\n    return counts\n\nprint(count_words("Red red portal SIGNAL red"))\n# Expected: {''red'': 3, ''portal'': 1, ''signal'': 1}',
    2, 'medium', 25
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_solution, explanation)
  VALUES (
    v_qid,
    E'def count_words(sentence):\n    counts = {}\n    for word in sentence.split():\n        word = word.lower()\n        if word in counts:\n            counts[word] += 1\n        else:\n            counts[word] = 1\n    return counts\n\nprint(count_words("Red red portal SIGNAL red"))\n# Expected: {''red'': 3, ''portal'': 1, ''signal'': 1}',
    'Bug 1 (12.5 pts): `counts[word] =+ 1` assigns unary `+1` instead of incrementing (`+= 1`). Bug 2 (12.5 pts): First occurrence initializes to `0` instead of `1`. Bonus: `.split()` safely ignores extra whitespace.'
  );

  -- Stage 2 Q4 (C)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, bug_count, difficulty, marks)
  VALUES (
    2, 4, 'Swap Relay Values',
    'This program is supposed to swap `a` and `b` using pointers and print `a=9, b=3`. Fix the 2 bugs.',
    'c',
    E'#include <stdio.h>\n\nvoid swap(int *x, int *y) {\n    int *temp = x;\n    x = y;\n    y = temp;\n}\n\nint main() {\n    int a = 3, b = 9;\n    swap(a, b);\n    printf("a=%d, b=%d\\n", a, b);\n    return 0;\n}',
    2, 'medium', 25
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_solution, explanation)
  VALUES (
    v_qid,
    E'#include <stdio.h>\n\nvoid swap(int *x, int *y) {\n    int temp = *x;\n    *x = *y;\n    *y = temp;\n}\n\nint main() {\n    int a = 3, b = 9;\n    swap(&a, &b);\n    printf("a=%d, b=%d\\n", a, b);\n    return 0;\n}',
    'Bug 1 (12.5 pts): `swap` only swaps local pointer copies instead of dereferencing values (`int temp = *x; *x = *y; *y = temp;`). Bug 2 (12.5 pts): `swap(a, b)` passes values instead of addresses `swap(&a, &b)`.'
  );

  -- ==========================================================================
  -- STAGE 3: INTO THE UPSIDE DOWN (4 Heavy Multi-Bug Programs: 2 Python, 2 C)
  -- ==========================================================================

  -- Stage 3 Q1 (Python)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, bug_count, difficulty, marks)
  VALUES (
    3, 1, 'Containment Grid BFS',
    'This BFS function should return the shortest step distance from `start` to `goal` in a 2D grid (`0` = open, `1` = rift wall), or `-1` if unreachable. It contains multiple syntax, logic, and runtime bugs — find and fix them all.',
    'python',
    E'from collections import deque\n\ndef shortest_escape(grid, start, goal):\n    rows = len(grid)\n    cols = len(grid[0])\n    queue = deque([start, 0])\n    visited = set(start)\n    directions = [(1, 0), (-1, 0), (0, 1), (0, -1)]\n\n    while queue\n        (r, c), dist = queue.pop()\n        if (r, c) == goal:\n            return dist\n\n        for dr, dc in directions:\n            nr, nc = r + dr, c + dc\n            if 0 <= nr <= rows and 0 <= nc <= cols:\n                if grid[nr][nc] == 0 and (nr, nc) not in visited:\n                    queue.append(((nr, nc), dist + 1))\n\n    return 0\n\nlab = [\n    [0, 1, 0, 0],\n    [0, 0, 0, 1],\n    [1, 1, 0, 0],\n]\nprint(shortest_escape(lab, (0, 0), (2, 3)))  # Expected: 5',
    6, 'nightmare', 50
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_solution, explanation)
  VALUES (
    v_qid,
    E'from collections import deque\n\ndef shortest_escape(grid, start, goal):\n    rows = len(grid)\n    cols = len(grid[0])\n    queue = deque([(start, 0)])\n    visited = {start}\n    directions = [(1, 0), (-1, 0), (0, 1), (0, -1)]\n\n    while queue:\n        (r, c), dist = queue.popleft()\n        if (r, c) == goal:\n            return dist\n\n        for dr, dc in directions:\n            nr, nc = r + dr, c + dc\n            if 0 <= nr < rows and 0 <= nc < cols:\n                if grid[nr][nc] == 0 and (nr, nc) not in visited:\n                    visited.add((nr, nc))\n                    queue.append(((nr, nc), dist + 1))\n\n    return -1\n\nlab = [\n    [0, 1, 0, 0],\n    [0, 0, 0, 1],\n    [1, 1, 0, 0],\n]\nprint(shortest_escape(lab, (0, 0), (2, 3)))  # Expected: 5',
    '6 bugs: (1) `deque([(start, 0)])` must wrap tuple in list. (2) `visited = {start}` (not `set(start)` which splits tuple ints). (3) Missing colon on `while queue:`. (4) `queue.pop()` makes it DFS instead of BFS (`popleft()`). (5) Bounds check `<= rows` / `<= cols` must be `< rows` / `< cols`. (6) Missing `visited.add((nr, nc))` causing infinite loops, and unreachable return should be `-1` not `0`.'
  );

  -- Stage 3 Q2 (C)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, bug_count, difficulty, marks)
  VALUES (
    3, 2, 'Linked Signal Archive',
    'This C program should build a singly linked list with values 10, 20, 30 (preserving order), print `10 -> 20 -> 30 -> NULL`, and free all memory cleanly without leaks or crashes. Fix every syntax, memory, and logic bug.',
    'c',
    E'#include <stdio.h>\n#include <stdlib.h>\n\ntypedef struct Node {\n    int value;\n    struct Node *next;\n} Node;\n\nvoid append(Node *head, int val) {\n    Node *new_node = (Node*)malloc(sizeof(Node*));\n    new_node->value = val;\n    new_node->next = NULL;\n\n    if (head == NULL) {\n        head = new_node;\n        return;\n    }\n    Node *curr = head;\n    while (curr != NULL) {\n        curr = curr->next;\n    }\n    curr->next = new_node;\n}\n\nvoid print_list(Node *head) {\n    while (head != NULL) {\n        printf("%d -> ", head->value);\n        head = head->next;\n    }\n    printf("NULL\\n")\n}\n\nvoid free_list(Node *head) {\n    while (head != NULL) {\n        free(head);\n        head = head->next;\n    }\n}\n\nint main() {\n    Node *head = NULL;\n    append(head, 10);\n    append(head, 20);\n    append(head, 30);\n    print_list(head);\n    free_list(head);\n    return 0;\n}',
    6, 'nightmare', 50
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_solution, explanation)
  VALUES (
    v_qid,
    E'#include <stdio.h>\n#include <stdlib.h>\n\ntypedef struct Node {\n    int value;\n    struct Node *next;\n} Node;\n\nvoid append(Node **head, int val) {\n    Node *new_node = (Node*)malloc(sizeof(Node));\n    if (new_node == NULL) return;\n    new_node->value = val;\n    new_node->next = NULL;\n\n    if (*head == NULL) {\n        *head = new_node;\n        return;\n    }\n    Node *curr = *head;\n    while (curr->next != NULL) {\n        curr = curr->next;\n    }\n    curr->next = new_node;\n}\n\nvoid print_list(Node *head) {\n    while (head != NULL) {\n        printf("%d -> ", head->value);\n        head = head->next;\n    }\n    printf("NULL\\n");\n}\n\nvoid free_list(Node *head) {\n    while (head != NULL) {\n        Node *next = head->next;\n        free(head);\n        head = next;\n    }\n}\n\nint main() {\n    Node *head = NULL;\n    append(&head, 10);\n    append(&head, 20);\n    append(&head, 30);\n    print_list(head);\n    free_list(head);\n    return 0;\n}',
    '6 bugs: (1) `append` must accept `Node **head` (called with `&head`) so head updates persist. (2) `malloc(sizeof(Node*))` allocates pointer size instead of `sizeof(Node)`. (3) Traversal `while (curr != NULL)` dereferences NULL on `curr->next`; must be `while (curr->next != NULL)`. (4) Missing semicolon after `printf("NULL\\n")`. (5) `free_list` causes use-after-free by reading `head->next` after `free(head)`. (6) Add NULL check after `malloc`.'
  );

  -- Stage 3 Q3 (Python)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, bug_count, difficulty, marks)
  VALUES (
    3, 3, 'Anomaly Event Ranker',
    'Given a list of `(sector, severity, timestamp)` readings, compute each sector''s total severity and return the top `k` sectors sorted by total severity descending, then sector name ascending on ties. Fix all bugs.',
    'python',
    E'def top_sectors(events, k):\n    totals = {}\n    for sector, severity, _ in events:\n        if severity < 0:\n            continue\n        totals[sector] = totals.get(sector, 0) + severity\n\n    ranked = sorted(totals.items(), key=lambda x: (-x[0], x[1]))\n    result = []\n    for i in range(k + 1):\n        if i < len(ranked):\n            result.append(ranked[i][1])\n    return result\n\nevents = [\n    ("Beta", 5, 100),\n    ("Alpha", 5, 102),\n    ("Gamma", -2, 105),\n    ("Delta", 9, 110),\n    ("Alpha", 4, 115),\n]\nprint(top_sectors(events, 2))  # Expected: ["Alpha", "Delta"]',
    4, 'hard', 45
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_solution, explanation)
  VALUES (
    v_qid,
    E'def top_sectors(events, k):\n    totals = {}\n    for sector, severity, _ in events:\n        if severity < 0:\n            continue\n        totals[sector] = totals.get(sector, 0) + severity\n\n    ranked = sorted(totals.items(), key=lambda x: (-x[1], x[0]))\n    result = []\n    for i in range(min(k, len(ranked))):\n        result.append(ranked[i][0])\n    return result\n\nevents = [\n    ("Beta", 5, 100),\n    ("Alpha", 5, 102),\n    ("Gamma", -2, 105),\n    ("Delta", 9, 110),\n    ("Alpha", 4, 115),\n]\nprint(top_sectors(events, 2))  # Expected: ["Alpha", "Delta"]',
    'Bugs: (1) Sort key `(-x[0], x[1])` negates the string sector name causing TypeError; should be `(-x[1], x[0])`. (2) `range(k + 1)` returns k+1 elements instead of k. (3) Appends `ranked[i][1]` (score) instead of `ranked[i][0]` (sector name). (4) Cleanly guard with `min(k, len(ranked))`.'
  );

  -- Stage 3 Q4 (C)
  INSERT INTO public.questions (stage_id, order_index, title, prompt, language, code_snippet, bug_count, difficulty, marks)
  VALUES (
    3, 4, 'Binary Search Rift Locator',
    'This C function performs binary search on a sorted array and prints the index of `target` (or `-1` if not found). Fix all bugs causing wrong answers, overflow, infinite loops, or compile failures.',
    'c',
    E'#include <stdio.h>\n\nint binary_search(int arr[], int n, int target) {\n    int low = 0;\n    int high = n;\n\n    while (low < high) {\n        int mid = (low + high) / 2;\n        if (arr[mid] = target) {\n            return mid;\n        } else if (arr[mid] < target) {\n            low = mid;\n        } else {\n            high = mid;\n        }\n    }\n    return 0;\n}\n\nint main() {\n    int signals[] = {4, 11, 19, 27, 33, 48, 52};\n    int n = sizeof(signals) / sizeof(signals[0]);\n    printf("Index of 33: %d\\n", binary_search(signals, n, 33));  // Expected: 4\n    printf("Index of 99: %d\\n", binary_search(signals, n, 99));  // Expected: -1\n    return 0;\n}',
    5, 'hard', 45
  ) RETURNING id INTO v_qid;
  INSERT INTO public.question_secrets (question_id, correct_solution, explanation)
  VALUES (
    v_qid,
    E'#include <stdio.h>\n\nint binary_search(int arr[], int n, int target) {\n    int low = 0;\n    int high = n - 1;\n\n    while (low <= high) {\n        int mid = low + (high - low) / 2;\n        if (arr[mid] == target) {\n            return mid;\n        } else if (arr[mid] < target) {\n            low = mid + 1;\n        } else {\n            high = mid - 1;\n        }\n    }\n    return -1;\n}\n\nint main() {\n    int signals[] = {4, 11, 19, 27, 33, 48, 52};\n    int n = sizeof(signals) / sizeof(signals[0]);\n    printf("Index of 33: %d\\n", binary_search(signals, n, 33));  // Expected: 4\n    printf("Index of 99: %d\\n", binary_search(signals, n, 99));  // Expected: -1\n    return 0;\n}',
    '5 bugs: (1) `high = n` reads out of bounds; should be `n - 1`. (2) `while (low < high)` skips checking single remaining element; should be `low <= high`. (3) Assignment `=` instead of comparison `==` in `if (arr[mid] == target)`. (4) `low = mid` / `high = mid` cause infinite loops; should be `mid + 1` and `mid - 1`. (5) Not-found return value should be `-1`, not `0` (index 0 is valid!). Bonus: overflow-safe `mid = low + (high - low) / 2`.'
  );
END $$;
