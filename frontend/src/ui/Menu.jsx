import { useEffect, useId, useRef, useState } from 'react';
import PopoverPanel from '../components/PopoverPanel';

// A "More" dropdown: one button that opens a short list of actions.
// items: [{ label, onSelect, hint?, tone?: 'danger', disabled?, divider? }]
// Arrow keys move, Enter picks, Escape or a click outside closes.
function Menu({ label = 'More', items, className = '', buttonClassName = '', children }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const id = useId();
  const choices = items.filter((item) => !item.divider && !item.disabled);

  useEffect(() => {
    if (!open) return undefined;
    function onDown(event) {
      if (panelRef.current?.contains(event.target) || buttonRef.current?.contains(event.target)) return;
      setOpen(false);
    }
    function onKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setActive((index) => (index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const item = choices[active];
        if (item) {
          setOpen(false);
          item.onSelect();
        }
      }
    }
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, active, choices]);

  return (
    <div className={`relative inline-flex ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          setActive(0);
          setOpen((value) => !value);
        }}
        className={buttonClassName}
      >
        {children || label}
      </button>
      {open && (
        <PopoverPanel
          ref={panelRef}
          anchorEl={buttonRef.current}
          id={id}
          role="menu"
          ariaLabel={label}
          className="mat min-w-[210px] rounded-[18px] p-1.5 text-[13px] text-text"
        >
          {items.map((item, index) => {
            if (item.divider) return <div key={`d${index}`} className="my-1 h-px bg-white/[0.08]" role="separator" />;
            const choiceIndex = choices.indexOf(item);
            return (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onPointerEnter={() => choiceIndex >= 0 && setActive(choiceIndex)}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className={`flex w-full items-center justify-between gap-6 rounded-[12px] px-3 py-2 text-left transition-colors disabled:opacity-40 ${
                  choiceIndex === active ? 'bg-white/[0.09]' : ''
                } ${item.tone === 'danger' ? 'text-error' : ''}`}
              >
                <span>{item.label}</span>
                {item.hint && <kbd className="font-sans text-[11px] text-text-muted">{item.hint}</kbd>}
              </button>
            );
          })}
        </PopoverPanel>
      )}
    </div>
  );
}

export default Menu;
