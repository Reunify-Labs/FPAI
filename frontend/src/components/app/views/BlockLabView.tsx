"use client"

import React, { useState, useRef } from "react"
import { useThemeColors, useIsDark } from "@/context/ThemeContext"
import { useScrollbarOnScroll } from "@/hooks/useScrollbarOnScroll"
import { FONTS } from "@/lib/constants"
import {
  MathBlock,
  CodeBlock,
  ParagraphBlock,
  TableBlock,
  GraphBlock,
  HeadingBlock,
  BulletListBlock,
  QuoteBlock,
  DefinitionBlock,
  DividerBlock,
  ImageBlock,
  YouTubeEmbedBlock,
  ReferencesBlock,
  KeyTermsBlock,
  QuizBlock,
  TableOfContentsBlock,
  TranslationBlock,
  SocialPostEmbedBlock,
  DateBlock,
  FlashcardBlock,
  ConclusionBlock,
  LinkEmbedBlock,
  VideoBlock,
} from "@/components/block-types"
import { parseGraphFromTable } from "@/lib/graphFromTable"
import type { BlockVariant } from "@/types/block-types"

/* ═══════════════════════════════════════════════════════════
 *  BlockLabView — Showcase of every block-type component
 *  with dummy data for styling experiments.
 * ═══════════════════════════════════════════════════════════ */

const VARIANTS: BlockVariant[] = ["view", "textbook", "chat", "card"]

/** Wrapper for each block showcase section */
function Section({ label, description, children }: { label: string; description: string; children: React.ReactNode }) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  return (
    <div style={{ marginBottom: 40 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 4 }}>
        <span style={{ fontFamily: FONTS.mono, fontSize: 11, fontWeight: 600, color: COLORS.accent, background: COLORS.accentDim, padding: "2px 8px", borderRadius: 4 }}>
          {label}
        </span>
        <span style={{ fontFamily: FONTS.sans, fontSize: 13, color: COLORS.textTertiary }}>{description}</span>
      </div>
      <div style={{ padding: "16px 0", borderTop: `1px solid ${isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)"}` }}>
        {children}
      </div>
    </div>
  )
}

export function BlockLabView() {
  const COLORS = useThemeColors()
  const scrollRef = useRef<HTMLDivElement>(null)
  useScrollbarOnScroll(scrollRef)
  const [variant, setVariant] = useState<BlockVariant>("view")

  const renderCell = (text: string) => <span>{text}</span>
  const renderItem = (text: string) => <span>{text}</span>

  // ─── Graph sample data for all 23 types ───
  const langHeaders = ["Language", "Popularity %"]
  const langBody: string[][] = [["Python", "28.1"], ["JavaScript", "17.4"], ["Java", "15.8"], ["C++", "10.2"], ["Rust", "4.7"]]
  const catHeaders = ["Category", "Share"]
  const catBody: string[][] = [["Frontend", "35"], ["Backend", "40"], ["DevOps", "15"], ["Design", "10"]]
  const yearHeaders = ["Year", "Users (M)", "Revenue ($M)"]
  const yearBody: string[][] = [["2020", "10", "5"], ["2021", "25", "15"], ["2022", "60", "45"], ["2023", "120", "110"], ["2024", "200", "250"]]
  const scatterHeaders = ["X", "Y"]
  const scatterBody: string[][] = [["1", "2"], ["3", "5"], ["5", "4"], ["7", "8"], ["9", "6"], ["11", "10"]]
  const bubbleHeaders = ["X", "Y", "Size"]
  const bubbleBody: string[][] = [["10", "20", "30"], ["30", "40", "15"], ["50", "10", "50"], ["70", "60", "25"], ["90", "30", "40"]]
  const stackHeaders = ["Quarter", "Product A", "Product B", "Product C"]
  const stackBody: string[][] = [["Q1", "30", "20", "15"], ["Q2", "35", "25", "18"], ["Q3", "28", "30", "22"], ["Q4", "40", "28", "25"]]

  const sampleChart = parseGraphFromTable("bar", langHeaders, langBody)
  const sampleHorizontalBar = parseGraphFromTable("horizontal_bar", langHeaders, langBody)
  const samplePieChart = parseGraphFromTable("pie", catHeaders, catBody)
  const sampleDonut = parseGraphFromTable("donut", catHeaders, catBody)
  const sampleLineChart = parseGraphFromTable("line", yearHeaders, yearBody)
  const sampleScatter = parseGraphFromTable("scatter", scatterHeaders, scatterBody)
  const sampleArea = parseGraphFromTable("area", yearHeaders, yearBody)
  const sampleStackedBar = parseGraphFromTable("stacked_bar", stackHeaders, stackBody)
  const sampleStackedArea = parseGraphFromTable("stacked_area", stackHeaders, stackBody)
  const sampleBubble = parseGraphFromTable("bubble", bubbleHeaders, bubbleBody)

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      {/* Header */}
      <div style={{ padding: "32px 40px 0", flexShrink: 0, maxWidth: 800, margin: "0 auto", width: "100%" }}>
        <h2 style={{ fontFamily: FONTS.sans, fontSize: 28, fontWeight: 600, color: COLORS.textPrimary, margin: "0 0 4px" }}>
          Block Lab
        </h2>
        <p style={{ fontFamily: FONTS.sans, fontSize: 14, color: COLORS.textTertiary, margin: "0 0 16px" }}>
          Every block-type component with sample data. Experiment with styling and functions.
        </p>

        {/* Variant picker */}
        <div style={{ display: "flex", gap: 6, marginBottom: 16 }}>
          {VARIANTS.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVariant(v)}
              style={{
                fontFamily: FONTS.mono,
                fontSize: 12,
                fontWeight: variant === v ? 600 : 400,
                padding: "5px 12px",
                borderRadius: 6,
                border: `1px solid ${variant === v ? COLORS.accent : COLORS.border}`,
                background: variant === v ? COLORS.accentDim : "transparent",
                color: variant === v ? COLORS.accent : COLORS.textSecondary,
                cursor: "pointer",
                transition: "all 0.15s",
              }}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable showcase */}
      <div ref={scrollRef} data-fp-scrollbar style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "16px 40px 120px", maxWidth: 800, margin: "0 auto", width: "100%" }}>

        {/* ─── 1. Heading ─── */}
        <Section label="HeadingBlock" description="h1–h4 with variant-specific typography">
          <HeadingBlock level={1} variant={variant} COLORS={COLORS}>Heading Level 1 — Title</HeadingBlock>
          <HeadingBlock level={2} variant={variant} COLORS={COLORS}>Heading Level 2 — Section</HeadingBlock>
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Heading Level 3 — Subsection</HeadingBlock>
          <HeadingBlock level={4} variant={variant} COLORS={COLORS}>Heading Level 4 — Subheading</HeadingBlock>
        </Section>

        {/* ─── 2. Paragraph ─── */}
        <Section label="ParagraphBlock" description="Variable-length text, agent decides sentence count">
          <ParagraphBlock variant={variant} COLORS={COLORS}>
            A neural network is a computational system inspired by the biological neurons in the human brain. It consists of layers of interconnected nodes that process information by passing signals forward through weighted connections. Each connection has a weight that gets adjusted during training, allowing the network to learn patterns from data.
          </ParagraphBlock>
          <ParagraphBlock variant={variant} COLORS={COLORS}>
            The key insight is that by stacking many simple nonlinear transformations, we can approximate arbitrarily complex functions — this is the universal approximation theorem.
          </ParagraphBlock>
        </Section>

        {/* ─── 3. BulletList ─── */}
        <Section label="BulletListBlock" description="All list styles: bullet, number, alphabet, roman, nested">
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Unordered (bullet)</HeadingBlock>
          <BulletListBlock
            variant={variant}
            COLORS={COLORS}
            renderItem={renderItem}
            items={[
              { text: "Gradient descent optimizes the loss function" },
              { text: "Backpropagation computes gradients efficiently" },
              { text: "Batch normalization stabilizes training" },
            ]}
          />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Ordered (number)</HeadingBlock>
          <BulletListBlock
            ordered
            listStyle="number"
            variant={variant}
            COLORS={COLORS}
            renderItem={renderItem}
            items={[
              { text: "Initialize weights randomly" },
              { text: "Forward pass: compute predictions" },
              { text: "Compute loss against ground truth" },
              { text: "Backward pass: compute gradients" },
              { text: "Update weights using optimizer" },
            ]}
          />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Alphabet (lowercase)</HeadingBlock>
          <BulletListBlock
            ordered
            listStyle="alphabet"
            variant={variant}
            COLORS={COLORS}
            renderItem={renderItem}
            items={[
              { text: "Supervised learning uses labeled data" },
              { text: "Unsupervised learning finds hidden patterns" },
              { text: "Reinforcement learning maximizes cumulative reward" },
              { text: "Semi-supervised learning combines both approaches" },
            ]}
          />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Alphabet (uppercase)</HeadingBlock>
          <BulletListBlock
            ordered
            listStyle="alphabet_upper"
            variant={variant}
            COLORS={COLORS}
            renderItem={renderItem}
            items={[
              { text: "Convolutional Neural Networks (CNNs)" },
              { text: "Recurrent Neural Networks (RNNs)" },
              { text: "Generative Adversarial Networks (GANs)" },
            ]}
          />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Roman (lowercase)</HeadingBlock>
          <BulletListBlock
            ordered
            listStyle="roman"
            variant={variant}
            COLORS={COLORS}
            renderItem={renderItem}
            items={[
              { text: "Define the problem and collect data" },
              { text: "Preprocess and clean the dataset" },
              { text: "Select and train the model" },
              { text: "Evaluate performance on test set" },
            ]}
          />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Roman (uppercase)</HeadingBlock>
          <BulletListBlock
            ordered
            listStyle="roman_upper"
            variant={variant}
            COLORS={COLORS}
            renderItem={renderItem}
            items={[
              { text: "Introduction to Neural Networks" },
              { text: "Training and Optimization" },
              { text: "Advanced Architectures" },
            ]}
          />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Nested (with children)</HeadingBlock>
          <BulletListBlock
            variant={variant}
            COLORS={COLORS}
            renderItem={renderItem}
            items={[
              {
                text: "Machine Learning Paradigms",
                children: [
                  {
                    text: "Supervised Learning",
                    children: [
                      { text: "Classification" },
                      { text: "Regression" },
                    ],
                  },
                  {
                    text: "Unsupervised Learning",
                    children: [
                      { text: "Clustering" },
                      { text: "Dimensionality Reduction" },
                    ],
                  },
                ],
              },
              {
                text: "Deep Learning Architectures",
                children: [
                  { text: "Transformers" },
                  { text: "CNNs" },
                  { text: "RNNs / LSTMs" },
                ],
              },
            ]}
          />
        </Section>

        {/* ─── 4. Code ─── */}
        <Section label="CodeBlock" description="Syntax-highlighted code — 25+ languages with real examples">
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Python</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="python" code={`import torch
import torch.nn as nn

class SimpleNet(nn.Module):
    def __init__(self, input_dim, hidden_dim, output_dim):
        super().__init__()
        self.fc1 = nn.Linear(input_dim, hidden_dim)
        self.relu = nn.ReLU()
        self.fc2 = nn.Linear(hidden_dim, output_dim)

    def forward(self, x):
        return self.fc2(self.relu(self.fc1(x)))`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>TypeScript</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="typescript" code={`interface User {
  id: string;
  name: string;
  email: string;
  roles: readonly string[];
}

async function getUser(id: string): Promise<User> {
  const res = await fetch(\`/api/users/\${id}\`);
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`);
  return res.json();
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>JavaScript</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="javascript" code={`const debounce = (fn, ms) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
};

document.querySelector('#search').addEventListener(
  'input',
  debounce((e) => console.log(e.target.value), 300)
);`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Rust</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="rust" code={`use std::collections::HashMap;

fn word_count(text: &str) -> HashMap<&str, usize> {
    let mut counts = HashMap::new();
    for word in text.split_whitespace() {
        *counts.entry(word).or_insert(0) += 1;
    }
    counts
}

fn main() {
    let text = "hello world hello rust world";
    let counts = word_count(text);
    for (word, count) in &counts {
        println!("{word}: {count}");
    }
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Go</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="go" code={`package main

import (
    "fmt"
    "net/http"
    "encoding/json"
)

type Response struct {
    Message string \`json:"message"\`
    Status  int    \`json:"status"\`
}

func handler(w http.ResponseWriter, r *http.Request) {
    resp := Response{Message: "Hello, World!", Status: 200}
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(resp)
}

func main() {
    http.HandleFunc("/", handler)
    fmt.Println("Server listening on :8080")
    http.ListenAndServe(":8080", nil)
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Java</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="java" code={`import java.util.stream.Collectors;
import java.util.List;
import java.util.Map;

public class WordFrequency {
    public static Map<String, Long> count(List<String> words) {
        return words.stream()
            .collect(Collectors.groupingBy(
                String::toLowerCase,
                Collectors.counting()
            ));
    }

    public static void main(String[] args) {
        var words = List.of("Java", "Python", "java", "Rust");
        count(words).forEach((k, v) ->
            System.out.printf("%s: %d%n", k, v));
    }
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>C++</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="cpp" code={`#include <iostream>
#include <vector>
#include <algorithm>

template <typename T>
T median(std::vector<T> v) {
    std::sort(v.begin(), v.end());
    size_t n = v.size();
    if (n % 2 == 0)
        return (v[n/2 - 1] + v[n/2]) / 2;
    return v[n/2];
}

int main() {
    std::vector<double> data = {3.1, 1.4, 1.5, 9.2, 6.5};
    std::cout << "Median: " << median(data) << std::endl;
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>C</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="c" code={`#include <stdio.h>
#include <stdlib.h>

typedef struct Node {
    int data;
    struct Node* next;
} Node;

Node* push(Node* head, int val) {
    Node* node = malloc(sizeof(Node));
    node->data = val;
    node->next = head;
    return node;
}

void print_list(Node* head) {
    for (Node* cur = head; cur; cur = cur->next)
        printf("%d -> ", cur->data);
    printf("NULL\\n");
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>C#</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="csharp" code={[
'using System.Linq;',
'',
'public record Product(string Name, decimal Price, string Category);',
'',
'public static class Analytics',
'{',
'    public static void PrintSummary(IEnumerable<Product> products)',
'    {',
'        var grouped = products',
'            .GroupBy(p => p.Category)',
'            .Select(g => new {',
'                Category = g.Key,',
'                Avg = g.Average(p => p.Price),',
'                Count = g.Count()',
'            });',
'',
'        foreach (var item in grouped)',
'            Console.WriteLine($"{item.Category}: {item.Count} items, avg {item.Avg:F2}");',
'    }',
'}',
].join('\n')} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Swift</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="swift" code={`import Foundation

struct Task: Codable, Identifiable {
    let id: UUID
    var title: String
    var isComplete: Bool

    mutating func toggle() {
        isComplete.toggle()
    }
}

func loadTasks(from url: URL) async throws -> [Task] {
    let (data, _) = try await URLSession.shared.data(from: url)
    return try JSONDecoder().decode([Task].self, from: data)
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Kotlin</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="kotlin" code={`data class User(val name: String, val age: Int)

fun List<User>.averageAge(): Double =
    map { it.age }.average()

fun main() {
    val users = listOf(
        User("Alice", 30),
        User("Bob", 25),
        User("Carol", 35)
    )
    println("Average age: \${users.averageAge()}")
    users.filter { it.age > 28 }
         .sortedByDescending { it.age }
         .forEach { println(it) }
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Ruby</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="ruby" code={`class BankAccount
  attr_reader :balance, :owner

  def initialize(owner, balance = 0)
    @owner = owner
    @balance = balance
  end

  def deposit(amount)
    raise ArgumentError, "Must be positive" unless amount > 0
    @balance += amount
    self
  end

  def to_s
    "#{owner}: $#{'%.2f' % balance}"
  end
end

acct = BankAccount.new("Alice").deposit(100).deposit(50)
puts acct`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>PHP</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="php" code={`<?php
class Router {
    private array $routes = [];

    public function get(string $path, callable $handler): void {
        $this->routes['GET'][$path] = $handler;
    }

    public function dispatch(string $method, string $uri): string {
        $handler = $this->routes[$method][$uri] ?? null;
        if (!$handler) {
            http_response_code(404);
            return json_encode(['error' => 'Not Found']);
        }
        return call_user_func($handler);
    }
}

$router = new Router();
$router->get('/api/health', fn() => json_encode(['status' => 'ok']));
?>`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Dart</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="dart" code={`class Result<T> {
  final T? value;
  final String? error;

  Result.success(this.value) : error = null;
  Result.failure(this.error) : value = null;

  bool get isSuccess => error == null;

  R fold<R>(R Function(T) onSuccess, R Function(String) onFailure) {
    if (isSuccess) return onSuccess(value as T);
    return onFailure(error!);
  }
}

void main() {
  final result = Result<int>.success(42);
  print(result.fold(
    (v) => 'Value: \$v',
    (e) => 'Error: \$e',
  ));
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Scala</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="scala" code={`case class Point(x: Double, y: Double) {
  def distanceTo(other: Point): Double =
    math.sqrt(math.pow(x - other.x, 2) + math.pow(y - other.y, 2))
}

object KMeans {
  def closestCenter(point: Point, centers: Seq[Point]): Int =
    centers.zipWithIndex.minBy { case (c, _) => point.distanceTo(c) }._2

  def updateCenters(points: Seq[Point], assignments: Seq[Int], k: Int): Seq[Point] =
    (0 until k).map { i =>
      val cluster = points.zip(assignments).filter(_._2 == i).map(_._1)
      Point(cluster.map(_.x).sum / cluster.size, cluster.map(_.y).sum / cluster.size)
    }
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Haskell</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="haskell" code={`module QuickSort where

quicksort :: Ord a => [a] -> [a]
quicksort []     = []
quicksort (x:xs) = quicksort smaller ++ [x] ++ quicksort larger
  where
    smaller = filter (<= x) xs
    larger  = filter (> x) xs

main :: IO ()
main = do
  let nums = [3, 6, 8, 10, 1, 2, 1]
  print (quicksort nums)`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Elixir</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="elixir" code={`defmodule Pipeline do
  def process(data) do
    data
    |> Enum.filter(&(&1 > 0))
    |> Enum.map(&(&1 * 2))
    |> Enum.sort(:desc)
    |> Enum.take(5)
  end
end

defmodule Counter do
  use GenServer

  def start_link(initial \\\\ 0), do: GenServer.start_link(__MODULE__, initial)
  def increment(pid), do: GenServer.cast(pid, :increment)
  def value(pid), do: GenServer.call(pid, :value)

  @impl true
  def init(count), do: {:ok, count}
  def handle_cast(:increment, count), do: {:noreply, count + 1}
  def handle_call(:value, _from, count), do: {:reply, count, count}
end`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Lua</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="lua" code={`local Vector = {}
Vector.__index = Vector

function Vector.new(x, y)
  return setmetatable({x = x, y = y}, Vector)
end

function Vector:magnitude()
  return math.sqrt(self.x^2 + self.y^2)
end

function Vector:__add(other)
  return Vector.new(self.x + other.x, self.y + other.y)
end

function Vector:__tostring()
  return string.format("(%g, %g)", self.x, self.y)
end

local a = Vector.new(3, 4)
local b = Vector.new(1, 2)
print(tostring(a + b), (a + b):magnitude())`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>SQL</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="sql" code={`SELECT u.name, COUNT(o.id) AS order_count, SUM(o.total) AS revenue
FROM users u
JOIN orders o ON u.id = o.user_id
WHERE o.created_at >= '2024-01-01'
GROUP BY u.name
HAVING SUM(o.total) > 1000
ORDER BY revenue DESC
LIMIT 10;`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Bash</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="bash" code={`#!/bin/bash
set -euo pipefail

deploy() {
  local env="\${1:?Usage: deploy <env>}"
  echo "Deploying to $env..."

  docker build -t "app:$env" .
  docker push "registry.example.com/app:$env"

  kubectl set image "deployment/app" "app=registry.example.com/app:$env"
  kubectl rollout status "deployment/app" --timeout=120s

  echo "Deployed to $env successfully"
}

deploy "$@"`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>HTML</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="html" code={`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Dashboard</title>
  <link rel="stylesheet" href="/styles.css" />
</head>
<body>
  <nav class="sidebar" role="navigation">
    <a href="/home" class="nav-link active">Home</a>
    <a href="/settings" class="nav-link">Settings</a>
  </nav>
  <main id="content">
    <h1>Welcome back</h1>
  </main>
  <script type="module" src="/app.js"></script>
</body>
</html>`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>CSS</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="css" code={`:root {
  --bg: #0a0a0a;
  --text: #ededed;
  --accent: #3b82f6;
}

.card {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 1rem;
  padding: 1.5rem;
  border-radius: 12px;
  background: var(--bg);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.card:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
}

@media (max-width: 640px) {
  .card { grid-template-columns: 1fr; }
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>JSON</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="json" code={`{
  "name": "fpai-frontend",
  "version": "2.40.0",
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "lint": "eslint"
  },
  "dependencies": {
    "react": "^19.0.0",
    "next": "^16.0.0"
  }
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>YAML</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="yaml" code={`name: CI Pipeline
on:
  push:
    branches: [main]
  pull_request:

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node: [18, 20]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: \${{ matrix.node }}
      - run: npm ci
      - run: npm test`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Docker</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="docker" code={`FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --production=false
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./
EXPOSE 3000
CMD ["npm", "start"]`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>GraphQL</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="graphql" code={`type User {
  id: ID!
  name: String!
  email: String!
  posts(limit: Int = 10): [Post!]!
}

type Post {
  id: ID!
  title: String!
  body: String!
  author: User!
  createdAt: DateTime!
}

type Query {
  user(id: ID!): User
  posts(filter: PostFilter): [Post!]!
}

input PostFilter {
  authorId: ID
  since: DateTime
}`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Markdown</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="markdown" code={`# Project README

> A brief description of what this project does.

## Installation

${"```"}bash
npm install my-package
${"```"}

## Features

- **Fast** — optimized for performance
- **Type-safe** — full TypeScript support

| Feature | Status |
|---------|--------|
| Auth    | Done   |
| API     | WIP    |`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Diff</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="diff" code={`--- a/src/config.ts
+++ b/src/config.ts
@@ -12,8 +12,10 @@
 export const config = {
   port: 3000,
-  database: 'postgres://localhost/mydb',
-  debug: false,
+  database: process.env.DATABASE_URL,
+  debug: process.env.NODE_ENV !== 'production',
+  redis: process.env.REDIS_URL,
+  maxRetries: 3,
 };`} />
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>LaTeX</HeadingBlock>
          <CodeBlock variant={variant} COLORS={COLORS} language="latex" code={`\\documentclass{article}
\\usepackage{amsmath, amssymb}

\\title{Gradient Descent Convergence}
\\author{First Principle AI}

\\begin{document}
\\maketitle

\\section{Theorem}
For a convex function $f$ with $L$-Lipschitz gradient:
\\begin{equation}
  f(x_k) - f(x^*) \\leq \\frac{L \\|x_0 - x^*\\|^2}{2k}
\\end{equation}

\\end{document}`} />
        </Section>

        {/* ─── 5. Math ─── */}
        <Section label="MathBlock" description="LaTeX math — display and inline, various equation types">
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Policy Gradient</HeadingBlock>
          <div style={{ margin: "12px 0", textAlign: "center" }}>
            <MathBlock tex="\\nabla_{\\theta} J(\\theta) = \\mathbb{E}_{\\pi_\\theta} \\left[ \\sum_{t=0}^{T} \\nabla_\\theta \\log \\pi_\\theta(a_t | s_t) \\cdot G_t \\right]" displayMode fallbackColor={COLORS.textSecondary} />
          </div>
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Inline — Softmax</HeadingBlock>
          <ParagraphBlock variant={variant} COLORS={COLORS}>
            The softmax function is defined as <MathBlock tex="\sigma(z_i) = \frac{e^{z_i}}{\sum_{j=1}^{K} e^{z_j}}" displayMode={false} fallbackColor={COLORS.textSecondary} /> where each output is a probability in the range (0, 1).
          </ParagraphBlock>
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Cross-Entropy Loss</HeadingBlock>
          <div style={{ margin: "12px 0", textAlign: "center" }}>
            <MathBlock tex="\\mathcal{L}(\\theta) = -\\frac{1}{N} \\sum_{i=1}^{N} \\left[ y_i \\log \\hat{y}_i + (1 - y_i) \\log(1 - \\hat{y}_i) \\right]" displayMode fallbackColor={COLORS.textSecondary} />
          </div>
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Matrix Multiplication</HeadingBlock>
          <div style={{ margin: "12px 0", textAlign: "center" }}>
            <MathBlock tex="\\mathbf{C} = \\mathbf{A} \\mathbf{B}, \\quad C_{ij} = \\sum_{k=1}^{n} A_{ik} B_{kj}" displayMode fallbackColor={COLORS.textSecondary} />
          </div>
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Definite Integral</HeadingBlock>
          <div style={{ margin: "12px 0", textAlign: "center" }}>
            <MathBlock tex="\\int_{a}^{b} f(x) \\, dx = F(b) - F(a)" displayMode fallbackColor={COLORS.textSecondary} />
          </div>
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Summation — Geometric Series</HeadingBlock>
          <div style={{ margin: "12px 0", textAlign: "center" }}>
            <MathBlock tex="\\sum_{k=0}^{n} ar^k = a \\cdot \\frac{1 - r^{n+1}}{1 - r}, \\quad r \\neq 1" displayMode fallbackColor={COLORS.textSecondary} />
          </div>
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Bayes&apos; Theorem</HeadingBlock>
          <div style={{ margin: "12px 0", textAlign: "center" }}>
            <MathBlock tex="P(A|B) = \\frac{P(B|A) \\cdot P(A)}{P(B)}" displayMode fallbackColor={COLORS.textSecondary} />
          </div>
        </Section>

        {/* ─── 6. Table ─── */}
        <Section label="TableBlock" description='Structured data table with optional "Analyze" action'>
          <TableBlock
            variant={variant}
            COLORS={COLORS}
            renderCell={renderCell}
            onAnalyze={() => alert("Analyze table triggered")}
            headers={["Model", "Parameters", "MMLU", "HumanEval", "Release"]}
            body={[
              ["GPT-4o", "~1.8T", "88.7%", "90.2%", "May 2024"],
              ["Claude 3.5 Sonnet", "~175B", "88.3%", "92.0%", "Jun 2024"],
              ["Gemini 1.5 Pro", "~540B", "85.9%", "71.9%", "Feb 2024"],
              ["Llama 3 70B", "70B", "82.0%", "81.7%", "Apr 2024"],
            ]}
          />
        </Section>

        {/* ─── 7. Graph ─── */}
        <Section label="GraphBlock" description="10 rendered graph types: bar, horizontal bar, pie, donut, line, scatter, area, stacked bar, stacked area, bubble">
          {sampleChart && (<><HeadingBlock level={3} variant={variant} COLORS={COLORS}>Bar</HeadingBlock><GraphBlock chart={sampleChart} variant={variant} COLORS={COLORS} onAnalyze={() => alert("Analyze")} /></>)}
          {sampleHorizontalBar && (<><HeadingBlock level={3} variant={variant} COLORS={COLORS}>Horizontal Bar</HeadingBlock><GraphBlock chart={sampleHorizontalBar} variant={variant} COLORS={COLORS} /></>)}
          {samplePieChart && (<><HeadingBlock level={3} variant={variant} COLORS={COLORS}>Pie</HeadingBlock><GraphBlock chart={samplePieChart} variant={variant} COLORS={COLORS} /></>)}
          {sampleDonut && (<><HeadingBlock level={3} variant={variant} COLORS={COLORS}>Donut</HeadingBlock><GraphBlock chart={sampleDonut} variant={variant} COLORS={COLORS} /></>)}
          {sampleLineChart && (<><HeadingBlock level={3} variant={variant} COLORS={COLORS}>Line</HeadingBlock><GraphBlock chart={sampleLineChart} variant={variant} COLORS={COLORS} /></>)}
          {sampleScatter && (<><HeadingBlock level={3} variant={variant} COLORS={COLORS}>Scatter</HeadingBlock><GraphBlock chart={sampleScatter} variant={variant} COLORS={COLORS} /></>)}
          {sampleArea && (<><HeadingBlock level={3} variant={variant} COLORS={COLORS}>Area</HeadingBlock><GraphBlock chart={sampleArea} variant={variant} COLORS={COLORS} /></>)}
          {sampleStackedBar && (<><HeadingBlock level={3} variant={variant} COLORS={COLORS}>Stacked Bar</HeadingBlock><GraphBlock chart={sampleStackedBar} variant={variant} COLORS={COLORS} /></>)}
          {sampleStackedArea && (<><HeadingBlock level={3} variant={variant} COLORS={COLORS}>Stacked Area</HeadingBlock><GraphBlock chart={sampleStackedArea} variant={variant} COLORS={COLORS} /></>)}
          {sampleBubble && (<><HeadingBlock level={3} variant={variant} COLORS={COLORS}>Bubble</HeadingBlock><GraphBlock chart={sampleBubble} variant={variant} COLORS={COLORS} /></>)}
        </Section>

        {/* ─── 8. Quote ─── */}
        <Section label="QuoteBlock" description="Blockquote / callout with accent border">
          <QuoteBlock variant={variant} COLORS={COLORS}>
            The only way to do great work is to love what you do. If you haven&apos;t found it yet, keep looking. Don&apos;t settle.
          </QuoteBlock>
        </Section>

        {/* ─── 9. Definition ─── */}
        <Section label="DefinitionBlock" description="Critical term definition with accent background">
          <DefinitionBlock variant={variant} COLORS={COLORS}>
            <strong>Gradient Descent</strong> — An iterative optimization algorithm that adjusts parameters in the direction of steepest decrease of the loss function. The step size is controlled by the learning rate hyperparameter.
          </DefinitionBlock>
          <DefinitionBlock variant={variant} COLORS={COLORS}>
            <strong>Transformer</strong> — A neural network architecture based on self-attention mechanisms that processes all input tokens in parallel, enabling efficient training on large datasets.
          </DefinitionBlock>
        </Section>

        {/* ─── 10. Image ─── */}
        <Section label="ImageBlock" description="Image with lightbox popup on click">
          <ImageBlock
            src="https://upload.wikimedia.org/wikipedia/commons/thumb/4/46/Colored_neural_network.svg/560px-Colored_neural_network.svg.png"
            alt="Neural network diagram"
            caption="A simple feedforward neural network with one hidden layer"
            variant={variant}
            COLORS={COLORS}
          />
        </Section>

        {/* ─── 11. Divider ─── */}
        <Section label="DividerBlock" description="Horizontal rule separator">
          <ParagraphBlock variant={variant} COLORS={COLORS}>Content above divider.</ParagraphBlock>
          <DividerBlock variant={variant} COLORS={COLORS} />
          <ParagraphBlock variant={variant} COLORS={COLORS}>Content below divider.</ParagraphBlock>
        </Section>

{/* ─── 13. Key Terms ─── */}
        <Section label="KeyTermsBlock" description="Term + definition pairs">
          <KeyTermsBlock
            variant={variant}
            COLORS={COLORS}
            terms={[
              { term: "Attention", definition: "A mechanism that allows the model to focus on different parts of the input sequence when producing each output token." },
              { term: "Embedding", definition: "A dense vector representation of a token that captures semantic meaning in a continuous space." },
              { term: "Tokenization", definition: "The process of converting raw text into a sequence of tokens (subwords, words, or characters) for model input." },
            ]}
          />
        </Section>

        {/* ─── 14. References ─── */}
        <Section label="ReferencesBlock" description="Numbered citations with optional links">
          <ReferencesBlock
            variant={variant}
            COLORS={COLORS}
            items={[
              { id: "ref-1", label: "1", text: "Vaswani et al. (2017). Attention Is All You Need.", url: "https://arxiv.org/abs/1706.03762" },
              { id: "ref-2", label: "2", text: "Devlin et al. (2019). BERT: Pre-training of Deep Bidirectional Transformers." },
              { id: "ref-3", label: "3", text: "Brown et al. (2020). Language Models are Few-Shot Learners.", url: "https://arxiv.org/abs/2005.14165" },
            ]}
          />
        </Section>

        {/* ─── 15. Quiz — all 7 question types ─── */}
        <Section label="QuizBlock" description="All 7 types: MC, T/F, multi-select, ordering, matching, short/long answer">
          <QuizBlock
            variant={variant}
            COLORS={COLORS}
            questions={[
              {
                id: "q1",
                question: "What does the 'softmax' function output?",
                type: "multiple_choice",
                options: [
                  "A single scalar value",
                  "A probability distribution that sums to 1",
                  "A binary classification",
                  "The maximum value in the input",
                ],
                correctIndex: 1,
                explanation: "Softmax converts a vector of real numbers into a probability distribution where all values are in (0,1) and sum to 1.",
              },
              {
                id: "q2",
                question: "Transformers use recurrent connections to process sequences.",
                type: "true_false",
                options: ["True", "False"],
                correctIndex: 1,
                explanation: "Transformers rely on self-attention, not recurrence. This allows parallel processing of all tokens.",
              },
              {
                id: "q3",
                question: "Which of the following are valid activation functions? (Select all that apply)",
                type: "multi_select",
                options: ["ReLU", "Softmin", "Sigmoid", "Tanh", "Linear Regression"],
                correctIndex: 0,
                correctIndices: [0, 2, 3],
                explanation: "ReLU, Sigmoid, and Tanh are standard activation functions. Softmin is a variant but not commonly listed. Linear Regression is a model, not an activation function.",
              },
              {
                id: "q4",
                question: "Put these steps of the machine learning pipeline in the correct order:",
                type: "ordering",
                options: [
                  "Train the model",
                  "Deploy to production",
                  "Collect and clean data",
                  "Evaluate on test set",
                ],
                correctIndex: 0,
                correctOrder: [2, 0, 3, 1],
                explanation: "The correct order is: Collect data → Train → Evaluate → Deploy.",
              },
              {
                id: "q5",
                question: "Match each term with its definition:",
                type: "matching",
                options: [],
                correctIndex: 0,
                matchPairs: [
                  { left: "Epoch", right: "One complete pass through the training data" },
                  { left: "Batch Size", right: "Number of samples per gradient update" },
                  { left: "Learning Rate", right: "Step size for parameter updates" },
                  { left: "Dropout", right: "Regularization by randomly zeroing neurons" },
                ],
              },
              {
                id: "q6",
                question: "What is the most commonly used optimizer in modern deep learning?",
                type: "short_answer",
                options: [],
                correctIndex: 0,
                acceptedAnswers: ["Adam", "adam", "ADAM", "Adam optimizer"],
                explanation: "Adam (Adaptive Moment Estimation) combines momentum and RMSprop, making it the default choice for most tasks.",
              },
              {
                id: "q7",
                question: "Explain how backpropagation works in a neural network. Include the role of the chain rule.",
                type: "long_answer",
                options: [],
                correctIndex: 0,
                acceptedAnswers: ["Backpropagation computes gradients of the loss function with respect to each weight by applying the chain rule of calculus, propagating error signals backward from the output layer to the input layer. Each layer's gradient is computed as the product of the local gradient and the gradient flowing from the subsequent layer."],
                explanation: "Backpropagation uses the chain rule to efficiently compute gradients layer by layer, from output to input.",
              },
            ]}
          />
        </Section>

        {/* ─── 16. Table of Contents ─── */}
        <Section label="TableOfContentsBlock" description="Clickable section links with smooth scroll">
          <TableOfContentsBlock
            variant={variant}
            COLORS={COLORS}
            items={[
              { id: "sec-a", label: "A", title: "What is a Neural Network?" },
              { id: "sec-b", label: "B", title: "Training with Backpropagation" },
              { id: "sec-c", label: "C", title: "The Transformer Architecture" },
              { id: "sec-d", title: "Conclusion" },
            ]}
          />
        </Section>

        {/* ─── 17. YouTube Embed ─── */}
        <Section label="YouTubeEmbedBlock" description="YouTube iframe embed">
          <YouTubeEmbedBlock
            url="https://www.youtube.com/watch?v=aircAruvnKk"
            title="But what is a Neural Network? | 3Blue1Brown"
            variant={variant}
            COLORS={COLORS}
          />
        </Section>

        {/* ─── 18. Translation ─── */}
        <Section label="TranslationBlock" description="Side-by-side original + translated text">
          <TranslationBlock
            original="Machine learning is a subset of artificial intelligence that enables systems to learn from data."
            translated="El aprendizaje automático es un subconjunto de la inteligencia artificial que permite a los sistemas aprender de los datos."
            language="Spanish"
            variant={variant}
            COLORS={COLORS}
          />
        </Section>

{/* ─── 20. Social Post Embed ─── */}
        <Section label="SocialPostEmbedBlock" description="Social media post card (X/Twitter)">
          <SocialPostEmbedBlock
            platform="Twitter"
            author="@karpathy"
            content="The hottest new programming language is English."
            url="https://twitter.com/karpathy/status/1617979122625712128"
            variant={variant}
            COLORS={COLORS}
          />
        </Section>

        {/* ─── 21. Date ─── */}
        <Section label="DateBlock" description="Formatted date display">
          <DateBlock date="2024-06-15" format="long" variant={variant} COLORS={COLORS} />
          <DateBlock date="2024-06-15" format="short" variant={variant} COLORS={COLORS} />
          <DateBlock date="2024-06-15" format="relative" variant={variant} COLORS={COLORS} />
        </Section>

        {/* ─── 22. Flashcard — all 5 variants ─── */}
        <Section label="FlashcardBlock" description="All 5 variants: vocabulary, terminology, concept, formula, definition">
          <FlashcardBlock
            variant={variant}
            COLORS={COLORS}
            cards={[
              { id: "fc1", front: "Gradient Descent", back: "An iterative optimization algorithm that adjusts parameters in the direction of steepest decrease of the loss function.", variant: "concept" },
              { id: "fc2", front: "Epoch", back: "One complete pass through the entire training dataset during model training.", variant: "terminology" },
              { id: "fc3", front: "Tensor", back: "A multi-dimensional array used as the fundamental data structure in deep learning frameworks like PyTorch and TensorFlow.", variant: "vocabulary" },
              { id: "fc4", front: "Cross-Entropy Loss", back: "L = -1/N * sum(y_i * log(y_hat_i) + (1-y_i) * log(1-y_hat_i))", variant: "formula" },
              { id: "fc5", front: "Machine Learning", back: "A branch of artificial intelligence that enables systems to learn and improve from experience without being explicitly programmed.", variant: "definition" },
            ]}
          />
        </Section>

        {/* ─── 23. Conclusion ─── */}
        <Section label="ConclusionBlock" description="Summary / conclusion with key takeaways">
          <ConclusionBlock
            variant={variant}
            COLORS={COLORS}
            title="Conclusion"
            content="Neural networks have revolutionized machine learning by enabling automatic feature extraction from raw data, eliminating the need for manual feature engineering."
            keyTakeaways={[
              "Neural networks learn hierarchical representations of data",
              "Backpropagation enables efficient gradient computation",
              "Transformer architecture has become the dominant paradigm for NLP",
            ]}
          />
        </Section>

        {/* ─── 24. Link Embed ─── */}
        <Section label="LinkEmbedBlock" description="Generic URL link preview card">
          <LinkEmbedBlock
            variant={variant}
            COLORS={COLORS}
            data={{
              url: "https://arxiv.org/abs/1706.03762",
              title: "Attention Is All You Need",
              description: "The dominant sequence transduction models are based on complex recurrent or convolutional neural networks...",
              siteName: "arXiv",
            }}
          />
        </Section>

{/* ─── 26. Video ─── */}
        <Section label="VideoBlock" description="Video / animation player (Manim animations)">
          <VideoBlock
            src="https://sample-videos.com/video321/mp4/240/big_buck_bunny_240p_1mb.mp4"
            variant={variant}
          />
        </Section>

      </div>
    </div>
  )
}
