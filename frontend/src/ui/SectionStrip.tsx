import { useEffect, useRef } from "react";
import { usePlaybackPosition, usePlayerState } from "../audio/hooks";
import { useT } from "../i18n/I18nProvider";
import type { PanelProps } from "./panels";
import { describeSection } from "../music/sections";
import { PanelHeader } from "./PanelHeader";

/**
 * The sections of the piece, to start playing from: one row that scrolls sideways (and keeps the section that
 * is playing in view), so that a piece with many sections does not take up the screen.
 */
export function SectionStrip({ piece, player }: PanelProps) {
  const t = useT();
  const { status } = usePlayerState(player);
  const { sectionId } = usePlaybackPosition(player);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const el = list.current;
    const chip = el?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!el || !chip) return;
    const left = chip.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
    el.scrollLeft = left - (el.clientWidth - chip.clientWidth) / 2;
  }, [sectionId, status]);

  return (
    <section>
      <PanelHeader title={t("sections.title")} />
      <ul ref={list} className="flex gap-2 overflow-x-auto pb-1">
        {piece.sections.map((section) => {
          const current = status !== "stopped" && section.id === sectionId;
          return (
            <li key={section.id} className="shrink-0">
              <button
                type="button"
                onClick={() => void player.playFromSection(section.id)}
                aria-current={current ? "true" : undefined}
                title={t("sections.playFromHere")}
                className={`rounded-md border px-3 py-2 text-left transition ${
                  current
                    ? "border-amber-400 bg-amber-400/15 text-amber-200"
                    : "border-zinc-800 bg-zinc-900 hover:border-zinc-600"
                }`}
              >
                <div className="text-sm font-medium">{section.name}</div>
                <div className="text-xs text-zinc-400">{t("sections.bars", { range: describeSection(piece, section) })}</div>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
