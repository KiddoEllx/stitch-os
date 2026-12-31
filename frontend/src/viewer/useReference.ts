import { useLayoutEffect, useRef, useState } from "react";
import {
  initialPlacement,
  pickRaster,
  referenceKey,
  type Raster,
  type Reference,
} from "./reference";
import type { DocumentState } from "./projectFiles";
import { headerSize, spaceError } from "./portable";
import { validView, view, type ImageView } from "./imageGeometry";

export type CommitReference = (
  next: Reference | undefined,
  name: string,
) => void;

// The keyed Player owns the live bitmap set, including states reachable by Redo.
export function useReference(
  data: DocumentState,
  commit: CommitReference,
  busy: boolean,
) {
  const { history, embedded } = data;
  const [local, setLocal] = useState<Reference>();
  const [alternative, setAlternative] = useState<Reference>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const image = embedded ?? local;
  const generation = useRef(0);
  const owned = useRef(new Set<Raster>());
  const active = useRef({ history, busy });
  useLayoutEffect(() => {
    active.current = { history, busy };
  }, [history, busy]);
  useLayoutEffect(() => {
    const keep = new Set<Raster>();
    for (const entry of history?.entries ?? [])
      if (entry.embedded) keep.add(entry.embedded.raster);
    if (local) keep.add(local.raster);
    if (alternative) keep.add(alternative.raster);
    for (const asset of owned.current)
      if (!keep.has(asset)) asset.bitmap.close();
    owned.current = keep;
  }, [local, history, alternative]);
  useLayoutEffect(
    () => () => {
      generation.current++;
      // StrictMode replays layout effects on the same mounted document.
      const retired = owned.current;
      owned.current = new Set();
      queueMicrotask(() => {
        for (const asset of retired)
          if (!owned.current.has(asset)) asset.bitmap.close();
      });
    },
    [],
  );

  function clearError() {
    setAlternative(undefined);
    setError("");
  }
  function cancel() {
    generation.current++;
    setLoading(false);
    clearError();
  }
  function remove() {
    cancel();
    setLocal(undefined);
    if (embedded) commit(undefined, "Remove reference");
  }
  function sessionOnly(next = image) {
    cancel();
    setLocal(next);
    if (embedded) commit(undefined, "Use session reference");
  }
  function setImage(next: Reference, name = "Change reference") {
    if (referenceKey(next) === referenceKey(image)) return;
    if (!validView(view(next))) {
      setError("Check the image size and center coordinates.");
      return;
    }
    clearError();
    if (embedded) commit(next, name);
    else setLocal(next);
  }
  async function applyEdit(next: ImageView, done: () => void) {
    if (loading || busy || !validView(next)) return;
    const ticket = ++generation.current;
    const state = active.current;
    clearError();
    try {
      if (embedded && headerSize(next) > headerSize(embedded)) {
        setLoading(true);
        const message = await spaceError(data, next);
        if (ticket !== generation.current || state !== active.current) return;
        if (message) {
          setError(message);
          setAlternative(next);
          return;
        }
      }
      setImage(next, "Edit image");
      done();
    } catch (err) {
      if (ticket === generation.current && state === active.current)
        setError(
          typeof err === "string"
            ? err
            : "Cannot measure project size. Try again.",
        );
    } finally {
      if (ticket === generation.current) setLoading(false);
    }
  }
  async function apply(picking: boolean, accepted?: () => void) {
    const ticket = ++generation.current;
    const state = active.current;
    const stale = () =>
      ticket !== generation.current || state !== active.current;
    let acquired: Raster | undefined;
    setLoading(true);
    clearError();
    try {
      let next = image;
      if (picking) {
        acquired = (await pickRaster()) ?? undefined;
        if (!acquired || stale()) return;
        const id = acquired.id;
        const existing = history?.entries.find(
          (entry) => entry.embedded?.raster.id === id,
        )?.embedded?.raster;
        next = {
          ...initialPlacement,
          opacity: 65,
          visible: true,
          raster: existing ?? acquired,
        };
      }
      if (!next) return;
      if (!picking || embedded) {
        const message = await spaceError(data, next);
        if (stale()) return;
        if (message) {
          setError(message);
          setAlternative(next);
          if (next.raster === acquired) acquired = undefined;
          return;
        }
        if (picking) setLocal(undefined);
        if (referenceKey(next) !== referenceKey(embedded))
          commit(next, picking ? "Replace reference" : "Embed reference");
      } else setLocal(next);
      if (next.raster === acquired) acquired = undefined;
      accepted?.();
    } catch (err) {
      if (!stale())
        setError(
          typeof err === "string"
            ? err
            : "Cannot display or measure this image. Try another PNG or JPEG.",
        );
    } finally {
      acquired?.bitmap.close();
      if (ticket === generation.current) setLoading(false);
    }
  }
  return {
    image,
    embedded: !!embedded,
    loading,
    error,
    clearError,
    alternative,
    sessionOnly,
    embed: () => apply(false),
    importImage: (accepted: () => void) => apply(true, accepted),
    setImage,
    applyEdit,
    remove,
    cancel,
  };
}
