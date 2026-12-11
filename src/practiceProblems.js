/**
 * Curated CodeTantra / HackerRank-style B.Tech Coding Lab problems.
 * Sample and hidden test cases run safely inside an isolated browser Web Worker
 * for JavaScript; Python and C++ starter templates can be sent for mentor review.
 */

export const PRACTICE_PROBLEMS = [
  {
    id: 'two-sum-indices',
    title: 'Two Sum Indices',
    subject: 'Data Structures & Algorithms (DSA)',
    difficulty: 'Easy',
    estimatedMinutes: 15,
    functionName: 'twoSum',
    statement:
      'Given an array of integers nums and an integer target, return the 0-based indices [i, j] (with i < j) of the two numbers such that they add up to target. Assume exactly one valid pair exists.',
    constraints: [
      '2 <= nums.length <= 10^4',
      '-10^9 <= nums[i], target <= 10^9',
      'Aim for O(n) time using a hash map instead of nested O(n^2) loops.',
    ],
    approachHint:
      'Iterate once while storing each seen value -> index in a Map. At index i, check whether (target - nums[i]) already exists in the Map.',
    starterCode: {
      javascript: `function twoSum(nums, target) {\n  // Write your O(n) solution using a Map\n  \n}`,
      python: `def two_sum(nums, target):\n    # Use a dict to store seen values -> index\n    pass`,
      cpp: `#include <vector>\n#include <unordered_map>\nusing namespace std;\n\nvector<int> twoSum(vector<int>& nums, int target) {\n    // Use unordered_map for O(n) lookup\n    return {};\n}`,
    },
    sampleTests: [
      { args: [[2, 7, 11, 15], 9], expected: [0, 1], label: 'nums=[2,7,11,15], target=9' },
      { args: [[3, 2, 4], 6], expected: [1, 2], label: 'nums=[3,2,4], target=6' },
    ],
    hiddenTests: [
      { args: [[3, 3], 6], expected: [0, 1], label: 'Duplicate values' },
      { args: [[-3, 4, 3, 90], 0], expected: [0, 2], label: 'Negative numbers summing to zero' },
    ],
  },
  {
    id: 'valid-parentheses',
    title: 'Balanced Brackets Checker',
    subject: 'Data Structures & Algorithms (DSA)',
    difficulty: 'Easy',
    estimatedMinutes: 15,
    functionName: 'isValidBrackets',
    statement:
      'Given a string s containing only the characters "(", ")", "{", "}", "[", and "]", return true if the brackets are closed in the correct order and false otherwise.',
    constraints: [
      '1 <= s.length <= 10^4',
      'Use a stack (LIFO) structure to match the most recent opening bracket.',
    ],
    approachHint:
      'Push opening brackets onto a stack. On each closing bracket, pop from the stack and verify it matches the corresponding opening bracket. At the end, the stack must be empty.',
    starterCode: {
      javascript: `function isValidBrackets(s) {\n  // Use an array as a stack\n  \n}`,
      python: `def is_valid_brackets(s):\n    # Use a list as a LIFO stack\n    pass`,
      cpp: `#include <stack>\n#include <string>\nusing namespace std;\n\nbool isValidBrackets(string s) {\n    // Push opening brackets and match on closing brackets\n    return false;\n}`,
    },
    sampleTests: [
      { args: ['()[]{}'], expected: true, label: 's="()[]{}"' },
      { args: ['(]'], expected: false, label: 's="(]"' },
    ],
    hiddenTests: [
      { args: ['{[]}'], expected: true, label: 'Nested brackets' },
      { args: ['((('], expected: false, label: 'Unclosed opening brackets' },
      { args: [')('], expected: false, label: 'Closing bracket before opening' },
    ],
  },
  {
    id: 'binary-search-index',
    title: 'Binary Search Target Index',
    subject: 'Data Structures & Algorithms (DSA)',
    difficulty: 'Easy',
    estimatedMinutes: 12,
    functionName: 'binarySearch',
    statement:
      'Given a sorted ascending array of unique integers nums and an integer target, return the index of target if found, or -1 if it does not exist. You must write an O(log n) algorithm.',
    constraints: [
      '1 <= nums.length <= 10^4',
      'nums is strictly increasing',
      'Compute mid safely without overflow: left + Math.floor((right - left) / 2)',
    ],
    approachHint:
      'Maintain two pointers left = 0 and right = nums.length - 1. While left <= right, inspect the middle element and discard half the search space each step.',
    starterCode: {
      javascript: `function binarySearch(nums, target) {\n  // Classic O(log n) two-pointer binary search\n  \n}`,
      python: `def binary_search(nums, target):\n    # Maintain left and right bounds\n    pass`,
      cpp: `#include <vector>\nusing namespace std;\n\nint binarySearch(vector<int>& nums, int target) {\n    // Maintain left <= right loop\n    return -1;\n}`,
    },
    sampleTests: [
      { args: [[-1, 0, 3, 5, 9, 12], 9], expected: 4, label: 'nums=[-1,0,3,5,9,12], target=9' },
      { args: [[-1, 0, 3, 5, 9, 12], 2], expected: -1, label: 'nums=[-1,0,3,5,9,12], target=2' },
    ],
    hiddenTests: [
      { args: [[5], 5], expected: 0, label: 'Single element found' },
      { args: [[5], -5], expected: -1, label: 'Single element missing' },
      { args: [[1, 4, 7, 10, 14], 14], expected: 4, label: 'Target at last index' },
    ],
  },
  {
    id: 'first-unique-char',
    title: 'First Non-Repeating Character',
    subject: 'C / C++ / Java / Python Programming',
    difficulty: 'Easy',
    estimatedMinutes: 15,
    functionName: 'firstUniqueChar',
    statement:
      'Given a string s, find the first non-repeating character in it and return its 0-based index. If no unique character exists, return -1.',
    constraints: [
      '1 <= s.length <= 10^5',
      'Two linear passes give O(n) time and O(1) space for fixed alphabets.',
    ],
    approachHint:
      'Pass 1: count the frequency of every character. Pass 2: walk from index 0 and return the first index whose character has count === 1.',
    starterCode: {
      javascript: `function firstUniqueChar(s) {\n  // Count character frequencies, then scan in order\n  \n}`,
      python: `def first_unique_char(s):\n    # Count frequencies first, then return earliest index with count == 1\n    pass`,
      cpp: `#include <string>\n#include <unordered_map>\nusing namespace std;\n\nint firstUniqueChar(string s) {\n    return -1;\n}`,
    },
    sampleTests: [
      { args: ['assignment'], expected: 0, label: 's="assignment" -> index 0 ("a")' },
      { args: ['aabb'], expected: -1, label: 's="aabb" -> -1' },
    ],
    hiddenTests: [
      { args: ['loveleetcode'], expected: 2, label: 'Unique char in middle' },
      { args: ['z'], expected: 0, label: 'Single character string' },
    ],
  },
  {
    id: 'max-subarray-kadane',
    title: 'Maximum Subarray Sum (Kadane)',
    subject: 'Data Structures & Algorithms (DSA)',
    difficulty: 'Medium',
    estimatedMinutes: 20,
    functionName: 'maxSubarraySum',
    statement:
      'Given an integer array nums (which may contain negative numbers), find the contiguous subarray (containing at least one number) that has the largest sum and return its sum.',
    constraints: [
      '1 <= nums.length <= 10^5',
      'nums can be all negative (e.g., [-5, -2, -9] -> -2).',
      'Solve in O(n) time and O(1) extra space.',
    ],
    approachHint:
      'Track currentSum = Math.max(nums[i], currentSum + nums[i]) and bestSum = Math.max(bestSum, currentSum). Initialize both with nums[0] so all-negative arrays work.',
    starterCode: {
      javascript: `function maxSubarraySum(nums) {\n  // Kadane's algorithm in O(n) time\n  \n}`,
      python: `def max_subarray_sum(nums):\n    # Initialize current and best with nums[0]\n    pass`,
      cpp: `#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint maxSubarraySum(vector<int>& nums) {\n    return 0;\n}`,
    },
    sampleTests: [
      { args: [[-2, 1, -3, 4, -1, 2, 1, -5, 4]], expected: 6, label: 'Subarray [4,-1,2,1] = 6' },
      { args: [[1]], expected: 1, label: 'Single element [1]' },
    ],
    hiddenTests: [
      { args: [[-8, -3, -6, -2, -5]], expected: -2, label: 'All-negative array' },
      { args: [[5, 4, -1, 7, 8]], expected: 23, label: 'Entire array positive sum' },
    ],
  },
  {
    id: 'merge-intervals',
    title: 'Merge Overlapping Intervals',
    subject: 'Data Structures & Algorithms (DSA)',
    difficulty: 'Medium',
    estimatedMinutes: 25,
    functionName: 'mergeIntervals',
    statement:
      'Given an array of intervals where intervals[i] = [start, end], merge all overlapping intervals and return an array of the non-overlapping intervals sorted by start time.',
    constraints: [
      '1 <= intervals.length <= 10^4',
      'Do not mutate the caller intervals unexpectedly; sort by start value first.',
    ],
    approachHint:
      'Sort a copy of intervals by start ascending. Compare each interval with the last interval in your result list: if interval[0] <= last[1], extend last[1] = Math.max(last[1], interval[1]).',
    starterCode: {
      javascript: `function mergeIntervals(intervals) {\n  // Sort by start time, then merge overlapping end times\n  \n}`,
      python: `def merge_intervals(intervals):\n    # Sort intervals by start, then merge\n    pass`,
      cpp: `#include <vector>\n#include <algorithm>\nusing namespace std;\n\nvector<vector<int>> mergeIntervals(vector<vector<int>>& intervals) {\n    return {};\n}`,
    },
    sampleTests: [
      {
        args: [[[1, 3], [2, 6], [8, 10], [15, 18]]],
        expected: [[1, 6], [8, 10], [15, 18]],
        label: '[[1,3],[2,6],[8,10],[15,18]]',
      },
      {
        args: [[[1, 4], [4, 5]]],
        expected: [[1, 5]],
        label: 'Touching intervals [[1,4],[4,5]]',
      },
    ],
    hiddenTests: [
      {
        args: [[[6, 8], [1, 9], [2, 4], [4, 7]]],
        expected: [[1, 9]],
        label: 'Unsorted nested intervals',
      },
      {
        args: [[[1, 4], [0, 0]]],
        expected: [[0, 0], [1, 4]],
        label: 'Disjoint unsorted intervals',
      },
    ],
  },
];

export function findPracticeProblem(id) {
  return PRACTICE_PROBLEMS.find((p) => p.id === id) || null;
}

