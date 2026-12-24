// LEVEL 2: short code with errors
// Paste code between the ` ` marks. Put the correct fix in ANSWERS.md, not here.
export default [
  // ---------- Question 1 ----------
  {
    language: "Python",
    question: "Fix it so it prints the sum of 1 to 5.",
    code: String.raw`total = 0
for i in range(1, 5):
    total += i
print(total)`,
  },
  // ---------- Question 2 ----------
  {
    language: "Java",
    question: "Fix the errors so it prints Run.",
    code: String.raw`public class Main {
    public static void main(String[] args) {
        String word = "Run"
        System.out.println(Word);
    }
}`,
  },
  // ---------- Question 3 ----------
  {
    language: "Python",
    question: "Fix it so it prints Even.",
    code: String.raw`n = 8
if n % 2 = 0
    print("Even")`,
  },
  // ---------- Question 4 ----------
  {
    language: "Java",
    question: "Fix it so every element is printed once.",
    code: String.raw`public class Main {
    public static void main(String[] args) {
        int[] a = {1, 2, 3};
        for (int i = 0; i <= a.length; i++) {
            System.out.println(a[i]);
        }
    }
}`,
  },
  // ---------- Question 5 ----------
  {
    language: "Python",
    question: "Fix it so it prints 5 4 3 2 1.",
    code: String.raw`n = 5
while n > 0:
    print(n)
n -= 1`,
  },
];
