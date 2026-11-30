import React, { useState, useRef, useEffect, useCallback } from 'react'
import './DocumentOutline.css'

interface DocumentOutlineProps {
  /** The scrolling preview element that contains the rendered headings */
  scrollerRef: React.RefObject<HTMLDivElement>
  /** Changes whenever the rendered HTML changes, so the outline is rebuilt */
  contentKey: string
}

interface OutlineItem {
  text: string
  /** 0 = shallowest heading level in the document */
  depth: number
}

const MAX_DEPTH = 3 // show the three shallowest heading levels present
const ACTIVE_OFFSET = 24 // px below the top edge at which a heading counts as "current"
const SCROLL_MARGIN = 16 // px of breathing room above a heading we jump to
const PIN_MS = 1000 // keep a clicked heading highlighted while the smooth scroll runs

export const DocumentOutline: React.FC<DocumentOutlineProps> = ({ scrollerRef, contentKey }) => {
  const [items, setItems] = useState<OutlineItem[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const headingsRef = useRef<HTMLElement[]>([])
  const pinRef = useRef<{ index: number; until: number } | null>(null)

  const updateActive = useCallback(() => {
    const scroller = scrollerRef.current
    const headings = headingsRef.current
    if (!scroller || headings.length === 0) return

    const pin = pinRef.current
    if (pin) {
      if (Date.now() < pin.until) {
        setActiveIndex(pin.index)
        return
      }
      pinRef.current = null
    }

    // Measured live rather than cached: images loading late shift the headings
    const threshold = scroller.getBoundingClientRect().top + ACTIVE_OFFSET
    let current = 0
    for (let i = 0; i < headings.length; i++) {
      if (headings[i].getBoundingClientRect().top <= threshold) {
        current = i
      } else {
        break
      }
    }
    setActiveIndex(current)
  }, [scrollerRef])

  // Rebuild the outline from the rendered headings
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return

    const all = Array.from(
      scroller.querySelectorAll<HTMLElement>('.preview-content :is(h1, h2, h3, h4, h5, h6)')
    ).filter((el) => el.textContent?.trim())

    const levelOf = (el: HTMLElement) => parseInt(el.tagName.slice(1), 10)
    const levels = Array.from(new Set(all.map(levelOf))).sort((a, b) => a - b).slice(0, MAX_DEPTH)
    const headings = all.filter((el) => levels.includes(levelOf(el)))

    headingsRef.current = headings
    pinRef.current = null
    setItems(
      headings.map((el) => ({
        text: el.textContent!.trim(),
        depth: levels.indexOf(levelOf(el)),
      }))
    )
    updateActive()
  }, [contentKey, scrollerRef, updateActive])

  // Track the current section while the preview scrolls
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return

    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        updateActive()
      })
    }

    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [scrollerRef, updateActive])

  const jumpTo = (index: number) => {
    const scroller = scrollerRef.current
    const heading = headingsRef.current[index]
    if (!scroller || !heading) return

    const top =
      heading.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop -
      SCROLL_MARGIN

    // Headings near the end can't reach the top of the pane, so position alone
    // would highlight an earlier one — pin the clicked heading for the jump.
    pinRef.current = { index, until: Date.now() + PIN_MS }
    setActiveIndex(index)
    scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
  }

  // A single heading isn't a hierarchy worth showing
  if (items.length < 2) return null

  return (
    <nav
      className="doc-outline"
      aria-label="Document outline"
      onMouseEnter={(e) => {
        // Long outlines scroll — open with the current section in view
        e.currentTarget.querySelector('.doc-outline-item.active')?.scrollIntoView({ block: 'nearest' })
      }}
    >
      <div className="doc-outline-rail" aria-hidden="true">
        {items.map((item, i) => (
          <span
            key={i}
            className={`doc-outline-tick depth-${item.depth} ${i === activeIndex ? 'active' : ''}`}
          />
        ))}
      </div>

      <ul className="doc-outline-panel">
        {items.map((item, i) => (
          <li key={i}>
            <button
              type="button"
              className={`doc-outline-item depth-${item.depth} ${i === activeIndex ? 'active' : ''}`}
              aria-current={i === activeIndex ? 'location' : undefined}
              onMouseEnter={(e) => {
                // Tooltip only when the label is cut off — otherwise it just covers the list
                const label = e.currentTarget.querySelector('.doc-outline-label')
                e.currentTarget.title =
                  label && label.scrollWidth > label.clientWidth ? item.text : ''
              }}
              onClick={() => jumpTo(i)}
            >
              <span className={`doc-outline-tick depth-${item.depth}`} />
              <span className="doc-outline-label">{item.text}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
