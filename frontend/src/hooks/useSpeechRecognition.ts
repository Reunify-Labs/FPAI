"use client"

import { useCallback, useRef, useState } from "react"

/**
 * Browser SpeechRecognition hook with toggle support.
 * Returns { active, toggle } — call toggle() to start/stop.
 * `onTranscript` fires with final transcript text.
 */
export function useSpeechRecognition(onTranscript: (text: string) => void) {
  const [active, setActive] = useState(false)
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const recognitionRef = useRef<any>(null)

  const toggle = useCallback(() => {
    /* Stop if currently active */
    if (active && recognitionRef.current) {
      recognitionRef.current.stop()
      recognitionRef.current = null
      setActive(false)
      return
    }

    const W = window as any
    const SR = W.SpeechRecognition || W.webkitSpeechRecognition
    if (!SR) return

    const recognition = new SR()
    recognition.continuous = false
    recognition.interimResults = false
    recognition.lang = "en-US"
    recognitionRef.current = recognition
    setActive(true)

    recognition.onresult = (e: any) => {
      const transcript: string = e.results[0][0].transcript
      onTranscript(transcript)
    }
    recognition.onend = () => {
      setActive(false)
      recognitionRef.current = null
    }
    recognition.onerror = () => {
      setActive(false)
      recognitionRef.current = null
    }
    recognition.start()
  }, [active, onTranscript])
  /* eslint-enable @typescript-eslint/no-explicit-any */

  return { active, toggle }
}
