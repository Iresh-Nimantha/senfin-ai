# Chat scrolling

Thin standard scrollbars and WebKit fallbacks use subdued thumbs and a stable gutter on main and dialogs. A ResizeObserver watches message content and viewport size. Following stops when the reader moves at least 110 pixels from the end. The jump control appears beyond 160 pixels. Explicit jumps respect reduced motion. Streaming updates avoid repeated smooth animations. Browser anchoring handles in-place changes above the viewport. Physical mobile keyboards and paginated history still need device testing.
