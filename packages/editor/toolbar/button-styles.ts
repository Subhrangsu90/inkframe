/** A square button of the toolbar with an icon, and the line between two groups. */
export const BUTTON_STYLES = `
  button {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: var(--nib-size-control);
    height: var(--nib-size-control);
    padding: 0;
    border: 0;
    border-radius: var(--nib-radius-control);
    background: transparent;
    color: var(--nib-text);
    cursor: pointer;
  }
  button:hover {
    background: var(--nib-hover);
  }
  button[aria-pressed='true'],
  button[aria-expanded='true'] {
    background: var(--nib-accent-soft);
    color: var(--nib-accent-text);
  }
  button[aria-disabled] {
    opacity: 0.4;
    cursor: not-allowed;
  }
  /* Inside the button, because a scrolling row cuts off what is outside. */
  button:focus-visible {
    outline: 2px solid var(--nib-accent-text);
    outline-offset: -2px;
  }
  svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.75;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  @media (pointer: coarse), (width < 768px) {
    button {
      width: var(--nib-size-touch);
      height: var(--nib-size-touch);
    }
  }
`;
