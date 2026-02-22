"use client"

import { useState, useEffect, useRef } from "react"

function autoCloseMarkdown(text: string): string {
    let fixed = text

    // 1. Close code blocks
    const codeBlocksCount = (fixed.match(/```/g) || []).length
    if (codeBlocksCount % 2 !== 0) fixed += "\n```"

    // 2. Strip closed code blocks to not mess up inline code/bold within them
    const noBlocks = fixed.replace(/```[\s\S]*?(```|$)/g, "")

    // 3. Close block math \[ \] 
    const blockMathOpen = (noBlocks.match(/\\\[/g) || []).length
    const blockMathClose = (noBlocks.match(/\\\]/g) || []).length
    if (blockMathOpen > blockMathClose) fixed += "\\]"

    // 4. Close double $$ 
    const displayMathCount = (noBlocks.match(/\$\$/g) || []).length
    if (displayMathCount % 2 !== 0) fixed += "$$"

    // 5. Close inline math \( \)
    const inlineMathOpen = (noBlocks.match(/\\\(/g) || []).length
    const inlineMathClose = (noBlocks.match(/\\\)/g) || []).length
    if (inlineMathOpen > inlineMathClose) fixed += "\\)"

    // 6. Close bold **
    const boldCount = (noBlocks.match(/\*\*/g) || []).length
    if (boldCount % 2 !== 0) fixed += "**"

    // 7. Close inline code
    const inlineCodeCount = (noBlocks.match(/(?<!\\)`/g) || []).length
    if (inlineCodeCount % 2 !== 0) fixed += "`"

    return fixed
}

interface UseStreamingTextOptions {
    enabled: boolean
    speed?: number
    onComplete?: () => void
    blockId?: string
}

/**
 * Hook that takes a full target string and "types" it out smoothly over time.
 * It also intelligently auto-closes markdown tags to prevent layout thrashing,
 * and appends a blinking cursor to the end.
 */
export function useStreamingText(
    targetContent: string,
    { enabled, speed = 40, onComplete, blockId }: UseStreamingTextOptions
): string {
    const [displayedIndex, setDisplayedIndex] = useState(0)
    const [isDone, setIsDone] = useState(!enabled)
    const [showCursor, setShowCursor] = useState(true)
    const tokens = useRef<string[]>([])
    const animationRef = useRef<number | undefined>(undefined)

    // Re-evaluate incoming content
    useEffect(() => {
        const matches = targetContent.match(/\S+\s*|\s+/g) || []

        // If the new content doesn't match the old content prefix, it's a completely new string! 
        // We should reset rather than jumping to the middle.
        const oldPrefix = tokens.current.slice(0, 3).join("")
        const newPrefix = matches.slice(0, 3).join("")
        const isCompletelyNew = tokens.current.length > 0 && oldPrefix !== newPrefix

        tokens.current = matches

        if (!enabled) {
            setDisplayedIndex(matches.length)
            setIsDone(true)
            onComplete?.()
        } else {
            if (isDone || isCompletelyNew) {
                setDisplayedIndex(0)
                setIsDone(false)
            }
        }
    }, [targetContent, enabled, isDone, onComplete])

    // Blinking cursor
    useEffect(() => {
        if (isDone) return
        const interval = setInterval(() => setShowCursor((c) => !c), 500)
        return () => clearInterval(interval)
    }, [isDone])

    // Frame tick for smooth animation
    useEffect(() => {
        if (!enabled || isDone) return

        let lastTime = performance.now()
        const msPerToken = 1000 / speed
        let currIndex = displayedIndex

        const tick = (now: number) => {
            // Safety check
            if (currIndex >= tokens.current.length) {
                setIsDone(true)
                onComplete?.()
                return
            }

            const delta = now - lastTime
            if (delta > msPerToken) {
                // Variable token reveal for buttery smooth feel
                const tokensToReveal = Math.floor(delta / msPerToken) + (Math.random() > 0.8 ? 1 : 0)
                currIndex += tokensToReveal
                lastTime = now

                if (currIndex >= tokens.current.length) {
                    currIndex = tokens.current.length
                }

                setDisplayedIndex(currIndex)

                // Find the closest scroller and auto scroll it smoothly
                setTimeout(() => {
                    const el = document.getElementById(blockId ? `streaming-anchor-${blockId}` : "streaming-bottom-anchor")
                    if (el) {
                        el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" })
                    }
                }, 10)
            }
            animationRef.current = requestAnimationFrame(tick)
        }

        animationRef.current = requestAnimationFrame(tick)
        return () => {
            if (animationRef.current) cancelAnimationFrame(animationRef.current)
        }
    }, [enabled, isDone, speed, displayedIndex, onComplete, blockId])

    if (!enabled || isDone) {
        return targetContent
    }

    const visibleText = tokens.current.slice(0, displayedIndex).join("")

    // Apply the cursor before fixing markdown so the cursor is safely inside fences
    let textWithCursor = visibleText
    if (showCursor) {
        textWithCursor += " ▍"
    }

    return autoCloseMarkdown(textWithCursor)
}
