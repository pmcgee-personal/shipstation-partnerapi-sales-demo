// frontend/src/shells/modern-wms/useFreshElementsContainer.js
//
// ElementsProvider's `container` prop is where its shadow root attaches, and
// that shadow root is not reliably torn down when the provider unmounts --
// reusing the same host <div> across mount/unmount cycles leaves behind
// stale/unstyled shadow DOM from the previous instance. This hook hands each
// mount a brand-new host element and removes it on unmount/deactivation.
//
// `active` controls whether a container should exist right now; `generation`
// (e.g. the active account or shipment id) forces a fresh container while
// `active` stays true.
//
// Same logic as the copy inside AccountSettingsElement.jsx. Left duplicated so
// that working file stays untouched; a follow-up can make it import this one.
import { useEffect, useRef, useState } from "react";

export function useFreshElementsContainer(active, generation) {
  const wrapperRef = useRef(null);
  const [container, setContainer] = useState(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || !active) {
      setContainer(null);
      return undefined;
    }

    const node = document.createElement("div");
    wrapper.appendChild(node);
    setContainer(node);

    return () => {
      node.remove();
      setContainer(null);
    };
  }, [active, generation]);

  return [wrapperRef, container];
}
