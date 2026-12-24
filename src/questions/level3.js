// LEVEL 3: long code with errors
// Paste code between the ` ` marks. Put the correct fix in ANSWERS.md, not here.
export default [
  // ---------- Question 1 ----------
  {
    language: "Java",
    question: "Expected output: Pass: 3, Average: 57.5, Topper: Max",
    code: String.raw`public class Main {
    static double average(int[] marks) {
        int sum = 0;
        for (int i = 1; i < marks.length; i++) {
            sum += marks[i];
        }
        return sum / marks.length;
    }

    static int passed(int[] marks) {
        int count = 0;
        for (int m : marks) {
            if (m > 40) count++;
        }
        return count;
    }

    public static void main(String[] args) {
        String[] names = {"Asha", "Ravi", "Max", "Neel"};
        int[] marks = {40, 35, 90, 65};
        int best = 0;
        for (int i = 0; i <= names.length; i++) {
            if (marks[i] < marks[best]) best = i;
        }
        System.out.println("Pass: " + passed(marks));
        System.out.println("Average: " + average(marks));
        System.out.println("Topper: " + names[best]);
    }
}`,
  },
  // ---------- Question 2 ----------
  {
    language: "C",
    question: "Expected output: Sum: 150, Largest: 50, First: 50, Last: 10",
    code: String.raw`#include <stdio.h>

void swap(int a, int b) {
    int temp = a;
    a = b;
    b = temp;
}

int main() {
    int a[5] = {10, 20, 30, 40, 50};
    int n = 5, sum, largest = 0;

    for (int i = 0; i <= n; i++) {
        sum += a[i];
        if (a[i] > largest)
            largest == a[i];
    }

    for (int i = 0; i < n; i++) {
        swap(a[i], a[n - 1 - i]);
    }

    printf("Sum: %d
", sum);
    printf("Largest: %d
", largest);
    printf("First: %d, Last: %d
", a[0], a[n - 1]);
    return 0;
}`,
  },
];
