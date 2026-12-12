import { MoreHorizontal } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

export function MoreActions({ label, className = 'icon-button shortcut-more-button', children }: {
  label: string
  className?: string
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  return (
    <div className="shortcut-more-wrap" ref={wrapper} onKeyDown={event => {
      if (open && event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        trigger.current?.focus()
      }
    }}>
      <button type="button" className={className} ref={trigger} aria-label={label} title={label} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(value => !value)}>
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
      {open && <div className="shortcut-popover" id={id} role="group" aria-label={label}>{children(() => {
        setOpen(false)
        trigger.current?.focus()
      })}</div>}
    </div>
  )
}
