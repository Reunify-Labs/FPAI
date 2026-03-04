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
  LearningObjectivesBlock,
  ReferencesBlock,
  KeyTermsBlock,
  QuizBlock,
  TableOfContentsBlock,
  TranslationBlock,
  DiagramBlock,
  SocialPostEmbedBlock,
  DateBlock,
  FlashcardBlock,
  ConclusionBlock,
  LinkEmbedBlock,
  SimulationBlock,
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

  const sampleChart = parseGraphFromTable("bar", ["Language", "Popularity %"], [
    ["Python", "28.1"],
    ["JavaScript", "17.4"],
    ["Java", "15.8"],
    ["C++", "10.2"],
    ["Rust", "4.7"],
  ])

  const samplePieChart = parseGraphFromTable("pie", ["Category", "Share"], [
    ["Frontend", "35"],
    ["Backend", "40"],
    ["DevOps", "15"],
    ["Design", "10"],
  ])

  const sampleLineChart = parseGraphFromTable("line", ["Year", "Users (M)", "Revenue ($M)"], [
    ["2020", "10", "5"],
    ["2021", "25", "15"],
    ["2022", "60", "45"],
    ["2023", "120", "110"],
    ["2024", "200", "250"],
  ])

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
        <Section label="BulletListBlock" description="Unordered and ordered lists">
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Unordered</HeadingBlock>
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
          <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Ordered</HeadingBlock>
          <BulletListBlock
            ordered
            variant={variant}
            COLORS={COLORS}
            renderItem={renderItem}
            items={[
              { text: "Initialize weights randomly", label: "1." },
              { text: "Forward pass: compute predictions", label: "2." },
              { text: "Compute loss against ground truth", label: "3." },
              { text: "Backward pass: compute gradients", label: "4." },
              { text: "Update weights using optimizer", label: "5." },
            ]}
          />
        </Section>

        {/* ─── 4. Code ─── */}
        <Section label="CodeBlock" description="Syntax-highlighted code with copy button">
          <CodeBlock
            variant={variant}
            COLORS={COLORS}
            language="python"
            code={`import torch
import torch.nn as nn

class SimpleNet(nn.Module):
    def __init__(self, input_dim, hidden_dim, output_dim):
        super().__init__()
        self.fc1 = nn.Linear(input_dim, hidden_dim)
        self.relu = nn.ReLU()
        self.fc2 = nn.Linear(hidden_dim, output_dim)

    def forward(self, x):
        return self.fc2(self.relu(self.fc1(x)))`}
          />
          <CodeBlock
            variant={variant}
            COLORS={COLORS}
            language="typescript"
            code={`const fetchData = async (url: string): Promise<Response> => {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' } })
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`)
  return res.json()
}`}
          />
        </Section>

        {/* ─── 5. Math ─── */}
        <Section label="MathBlock" description="LaTeX math — display and inline modes">
          <div style={{ margin: "12px 0", textAlign: "center" }}>
            <MathBlock tex="\\nabla_{\\theta} J(\\theta) = \\mathbb{E}_{\\pi_\\theta} \\left[ \\sum_{t=0}^{T} \\nabla_\\theta \\log \\pi_\\theta(a_t | s_t) \\cdot G_t \\right]" displayMode fallbackColor={COLORS.textSecondary} />
          </div>
          <ParagraphBlock variant={variant} COLORS={COLORS}>
            The softmax function is defined as <MathBlock tex="\sigma(z_i) = \frac{e^{z_i}}{\sum_{j=1}^{K} e^{z_j}}" displayMode={false} fallbackColor={COLORS.textSecondary} /> where each output is a probability in the range (0, 1).
          </ParagraphBlock>
          <div style={{ margin: "12px 0", textAlign: "center" }}>
            <MathBlock tex="\\mathcal{L}(\\theta) = -\\frac{1}{N} \\sum_{i=1}^{N} \\left[ y_i \\log \\hat{y}_i + (1 - y_i) \\log(1 - \\hat{y}_i) \\right]" displayMode fallbackColor={COLORS.textSecondary} />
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

        {/* ─── 7. Chart ─── */}
        <Section label="GraphBlock" description="SVG graphs from table data — bar, pie, line, area, scatter, and more">
          {sampleChart && (
            <>
              <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Bar Chart</HeadingBlock>
              <GraphBlock chart={sampleChart} variant={variant} COLORS={COLORS} onAnalyze={() => alert("Analyze chart")} />
            </>
          )}
          {samplePieChart && (
            <>
              <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Pie Chart</HeadingBlock>
              <GraphBlock chart={samplePieChart} variant={variant} COLORS={COLORS} />
            </>
          )}
          {sampleLineChart && (
            <>
              <HeadingBlock level={3} variant={variant} COLORS={COLORS}>Line Chart</HeadingBlock>
              <GraphBlock chart={sampleLineChart} variant={variant} COLORS={COLORS} />
            </>
          )}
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

        {/* ─── 12. Learning Objectives ─── */}
        <Section label="LearningObjectivesBlock" description="Objectives list in accent-bordered container">
          <LearningObjectivesBlock
            variant={variant}
            COLORS={COLORS}
            objectives={[
              "Understand the architecture of transformer models",
              "Explain how self-attention mechanisms work",
              "Implement a basic attention layer in PyTorch",
              "Compare transformers with RNNs and CNNs for sequence tasks",
            ]}
          />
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

        {/* ─── 15. Quiz ─── */}
        <Section label="QuizBlock" description="Interactive multiple-choice with answer reveal">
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
              },
              {
                id: "q2",
                question: "Transformers use recurrent connections to process sequences.",
                type: "true_false",
                options: ["True", "False"],
                correctIndex: 1,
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

        {/* ─── 19. Diagram ─── */}
        <Section label="DiagramBlock" description="Structured diagrams — timeline, flowchart, venn, mind map, etc.">
          <DiagramBlock
            data={{ diagramType: "flowchart", title: "Neural Network Training Pipeline", nodes: [{ id: "1", label: "Input" }, { id: "2", label: "Forward Pass" }, { id: "3", label: "Loss" }, { id: "4", label: "Backward Pass" }], edges: [{ from: "1", to: "2" }, { from: "2", to: "3" }, { from: "3", to: "4" }] }}
            variant={variant}
            COLORS={COLORS}
          />
          <DiagramBlock
            data={{ diagramType: "timeline", title: "AI Milestones", items: [{ label: "Perceptron", date: "1958" }, { label: "Backpropagation", date: "1986" }, { label: "AlexNet", date: "2012" }, { label: "Transformer", date: "2017" }, { label: "GPT-4", date: "2023" }] }}
            variant={variant}
            COLORS={COLORS}
          />
          <DiagramBlock
            data={{ diagramType: "venn", title: "AI vs ML vs DL", sets: [{ label: "Artificial Intelligence", items: ["Expert Systems", "Planning"] }, { label: "Machine Learning", items: ["SVM", "Random Forest"] }, { label: "Deep Learning", items: ["CNN", "RNN", "Transformer"] }] }}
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

        {/* ─── 22. Flashcard ─── */}
        <Section label="FlashcardBlock" description="Vocabulary / terminology / concept flashcards with flip">
          <FlashcardBlock
            variant={variant}
            COLORS={COLORS}
            cards={[
              { id: "fc1", front: "Gradient Descent", back: "An iterative optimization algorithm that adjusts parameters in the direction of steepest decrease of the loss function.", variant: "concept" },
              { id: "fc2", front: "Epoch", back: "One complete pass through the entire training dataset during model training.", variant: "terminology" },
              { id: "fc3", front: "Overfitting", back: "When a model learns the training data too well, including noise, and performs poorly on unseen data.", variant: "concept" },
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

        {/* ─── 25. Simulation ─── */}
        <Section label="SimulationBlock" description="Interactive 2D/3D simulation playground">
          <SimulationBlock
            variant={variant}
            COLORS={COLORS}
            config={{
              simulationType: "2d",
              title: "Gradient Descent Visualization",
              description: "Watch how gradient descent navigates a loss landscape to find the minimum.",
              parameters: [
                { name: "Learning Rate", defaultValue: 0.01, min: 0.001, max: 1, step: 0.001 },
                { name: "Momentum", defaultValue: 0.9, min: 0, max: 0.99, step: 0.01 },
              ],
            }}
          />
        </Section>

      </div>
    </div>
  )
}
