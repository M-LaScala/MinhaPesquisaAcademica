import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  Category,
  Excerpt,
  FieldDef,
  ProjectData,
  Source,
} from "@shared/types";
import { useStore } from "../store";
import { Icon } from "../components/common";
import {
  DateInputs,
  EditableText,
  SelectInput,
  YesNoInput,
  displayValue,
  AuthorsInputs,
} from "../components/editors";
import { ExcerptModal, NewExcerptModal } from "../components/ExcerptModals";
import { SourceDrawer } from "../components/SourceDrawer";
import { ColumnsPanel } from "../components/ColumnsPanel";
import { Modal } from "../components/common";
import { BASE_SUBS, type SubDef } from "./columns";
import {
  contrastText,
  excerptText,
  optionsFor,
  pageLabel,
  pendingNames,
  referenceFor,
  softTint,
  sourceShortLabel,
} from "../util";
import { RefText } from "../components/Reference";
import { FilterBar } from "../components/FilterBar";
import { ExportReviewModal } from "../components/ExportModal";
import { applyFilters } from "../filters";

interface GenCol {
  kind: "gen";
  id: string;
  field: FieldDef;
  width: number;
  sticky: boolean;
}
interface SubCol {
  kind: "sub";
  id: string;
  cat: Category;
  sub: SubDef;
  width: number;
  groupStart: boolean;
}
type Col = GenCol | SubCol;

function defaultGenWidth(f: FieldDef): number {
  if (f.role === "title") return 230;
  if (f.role === "reference") return 220;
  switch (f.type) {
    case "longtext":
      return 220;
    case "authors":
      return 170;
    case "date":
      return 110;
    case "yesno":
      return 130;
    case "select":
      return 140;
    default:
      return 160;
  }
}

export function useColumns(data: ProjectData): {
  gen: GenCol[];
  subs: SubCol[];
  cats: Category[];
} {
  return useMemo(() => {
    const widths = data.project.view.colWidths;
    const hiddenSubs = new Set(data.project.view.hiddenSubfields);
    const srcFields = data.fields.filter(
      (f) => f.level === "source" && !f.hidden,
    );
    // A coluna de título fica sempre primeiro e fixa à esquerda.
    const title = srcFields.find((f) => f.role === "title");
    const ordered = title
      ? [title, ...srcFields.filter((f) => f !== title)]
      : srcFields;
    const gen: GenCol[] = ordered.map((f) => ({
      kind: "gen",
      id: `f:${f.id}`,
      field: f,
      width: widths[`f:${f.id}`] ?? defaultGenWidth(f),
      sticky: f === title,
    }));
    const excerptFields = data.fields.filter(
      (f) => f.level === "excerpt" && !f.hidden,
    );
    const allSubs: SubDef[] = [
      ...BASE_SUBS.filter((s) => s.key === "text" || !hiddenSubs.has(s.key)),
      ...excerptFields.map((f) => ({
        key: `x:${f.id}`,
        label: f.name,
        width: 180,
        field: f,
      })),
    ];
    const cats = data.categories.filter((c) => !c.hidden);
    const subs: SubCol[] = [];
    for (const cat of cats) {
      const list = cat.collapsed ? allSubs.slice(0, 1) : allSubs;
      list.forEach((sub, i) =>
        subs.push({
          kind: "sub",
          id: `${cat.id}:${sub.key}`,
          cat,
          sub,
          width:
            widths[`${cat.id}:${sub.key}`] ?? (cat.collapsed ? 140 : sub.width),
          groupStart: i === 0,
        }),
      );
    }
    return { gen, subs, cats };
  }, [data.fields, data.categories, data.project.view]);
}

export function ReviewView(props: { embedded?: boolean } = {}): ReactNode {
  const data = useStore((s) => s.data)!;
  const focusSourceId = useStore((s) => s.focusSourceId);
  const focusExcerptId = useStore((s) => s.focusExcerptId);
  const clearFocus = useStore((s) => s.clearFocus);
  const updateView = useStore((s) => s.updateView);
  const reload = useStore((s) => s.reload);
  const persist = useStore((s) => s.persist);
  const columns = useColumns(data);
  const filters = useStore((s) => s.filters);
  // Com filtro de categoria, só as colunas dessas categorias aparecem (as outras ficariam vazias).
  const { gen, subs, cats } = useMemo(() => {
    if (!filters.categoryIds.length) return columns;
    const keep = new Set(filters.categoryIds);
    return {
      gen: columns.gen,
      subs: columns.subs.filter((c) => keep.has(c.cat.id)),
      cats: columns.cats.filter((c) => keep.has(c.id)),
    };
  }, [columns, filters.categoryIds]);
  const [tempWidths, setTempWidths] = useState<Record<string, number>>({});
  const [showColumns, setShowColumns] = useState(false);
  const [drawerSource, setDrawerSource] = useState<string | null>(null);
  const [newExcerptFor, setNewExcerptFor] = useState<string | null>(null);
  const [openExcerpt, setOpenExcerpt] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Mantém o nome da categoria visível ao rolar para o lado (sticky aninhado não funciona dentro do cabeçalho fixo).
  useEffect(() => {
    const wrap = scrollRef.current;
    if (!wrap) return;
    let frame = 0;
    const update = (): void => {
      frame = 0;
      const table = wrap.querySelector<HTMLElement>("table.review");
      const titleW = table
        ? parseFloat(getComputedStyle(table).getPropertyValue("--title-w")) || 0
        : 0;
      const edge = wrap.getBoundingClientRect().left + titleW;
      wrap.querySelectorAll<HTMLElement>("th.cat-head").forEach((th) => {
        const label = th.querySelector<HTMLElement>(".cat-label");
        if (!label) return;
        const room = th.clientWidth - label.offsetWidth - 36;
        const shift = Math.max(
          0,
          Math.min(edge - th.getBoundingClientRect().left, room),
        );
        label.style.transform = shift > 0 ? `translateX(${shift}px)` : "";
      });
    };
    const onScroll = (): void => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    wrap.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(onScroll);
    const table = wrap.querySelector("table.review");
    if (table) ro.observe(table);
    onScroll();
    return () => {
      wrap.removeEventListener("scroll", onScroll);
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [columns, data.sources.length, data.excerpts.length]);

  const cols: Col[] = [...gen, ...subs];
  const widthOf = (c: Col): number => tempWidths[c.id] ?? c.width;
  const totalWidth = cols.reduce((sum, c) => sum + widthOf(c), 0);

  // Trechos agrupados por fonte, na ordem do artigo (página e posição), já com os filtros aplicados.
  const result = useMemo(() => applyFilters(data, filters), [data, filters]);
  const bySource = result.excerptsBySource;
  const [showExport, setShowExport] = useState(false);

  // Com muitas fontes, só os blocos perto da área visível são desenhados (os outros reservam o espaço).
  // Com 100 artigos e 1.500 trechos a tabela completa passa de 200 mil elementos na tela.
  const windowed = result.sources.length > 25;
  const [near, setNear] = useState<Set<string>>(() => new Set());
  const heights = useRef(new Map<string, number>());
  useEffect(() => {
    const root = scrollRef.current;
    if (!windowed || !root) return;
    const io = new IntersectionObserver(
      (entries) =>
        setNear((prev) => {
          let next: Set<string> | null = null;
          for (const e of entries) {
            const id = (e.target as HTMLElement).dataset.source;
            if (!id) continue;
            if (e.isIntersecting && !prev.has(id))
              (next ??= new Set(prev)).add(id);
            else if (!e.isIntersecting && prev.has(id)) {
              heights.current.set(id, e.boundingClientRect.height);
              (next ??= new Set(prev)).delete(id);
            }
          }
          return next ?? prev;
        }),
      { root, rootMargin: "1500px 0px" },
    );
    root.querySelectorAll("tbody.block").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [windowed, result.sources, near]);

  useEffect(() => {
    if (!focusSourceId) return;
    const el = document.getElementById(`block-${focusSourceId}`);
    if (el) {
      el.scrollIntoView({ block: "start", behavior: "smooth" });
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), 1600);
    }
    clearFocus();
  }, [focusSourceId, clearFocus]);

  useEffect(() => {
    if (!focusExcerptId) return;
    const target = data.excerpts.find((e) => e.id === focusExcerptId);
    if (windowed && target && !near.has(target.source_id)) {
      // Bloco ainda não desenhado: rola até ele; quando aparecer, este efeito roda de novo.
      document
        .getElementById(`block-${target.source_id}`)
        ?.scrollIntoView({ block: "center" });
      return;
    }
    const t = setTimeout(() => {
      const row = document.querySelector<HTMLElement>(
        `tr[data-excerpt="${focusExcerptId}"]`,
      );
      if (row) {
        const cell = row.querySelector<HTMLElement>("td.sub-cell.filled");
        (cell ?? row).scrollIntoView({
          block: "center",
          inline: "center",
          behavior: "smooth",
        });
        row.classList.add("flash-row");
        setTimeout(() => row.classList.remove("flash-row"), 1800);
      }
      clearFocus();
    }, 60);
    return () => clearTimeout(t);
  }, [focusExcerptId, clearFocus, data.excerpts, windowed, near]);

  const startResize = (col: Col, e: React.MouseEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = widthOf(col);
    let last = startW;
    const onMove = (ev: MouseEvent): void => {
      last = Math.max(70, Math.round(startW + ev.clientX - startX));
      setTempWidths((t) => ({ ...t, [col.id]: last }));
    };
    const onUp = (): void => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      updateView({
        colWidths: { ...data.project.view.colWidths, [col.id]: last },
      });
      setTempWidths((t) => {
        const { [col.id]: _, ...rest } = t;
        return rest;
      });
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const addSource = async (): Promise<void> => {
    let id: string | null = null;
    await persist(async () => {
      id = (await window.api.createSource(data.project.id)).id;
    });
    await reload();
    if (id) {
      setDrawerSource(id);
      setTimeout(() => {
        const el = document.getElementById(`block-${id}`);
        el?.scrollIntoView({ block: "center" });
      }, 50);
    }
  };

  const collapsedCats = data.categories.filter((c) => c.collapsed && !c.hidden);
  const hiddenCats = data.categories.filter((c) => c.hidden);
  const hiddenSubs = BASE_SUBS.filter((s) =>
    data.project.view.hiddenSubfields.includes(s.key),
  );

  return (
    <div className={`review-view ${props.embedded ? "embedded" : ""}`}>
      <div className="view-head">
        <div className="view-title">
          <Icon name="review" size={18} />
          <h1>Revisão de literatura</h1>
          <span className="muted small">
            {data.sources.length} fonte(s) · {data.excerpts.length} trecho(s)
          </span>
        </div>
        <div className="view-actions">
          <button className="btn" onClick={() => setShowExport(true)}>
            <Icon name="download" /> Exportar
          </button>
          <button
            className="btn"
            onClick={() => setShowColumns((v) => !v)}
            aria-expanded={showColumns}
          >
            <Icon name="columns" /> Colunas
          </button>
          <button className="btn primary" onClick={() => void addSource()}>
            <Icon name="plus" /> Fonte
          </button>
        </div>
        {showColumns && <ColumnsPanel onClose={() => setShowColumns(false)} />}
      </div>
      <FilterBar
        shown={{
          sources: result.sources.length,
          excerpts: result.excerptCount,
        }}
      />

      <div className="table-scroll" ref={scrollRef}>
        <table
          className="review"
          style={
            {
              width: totalWidth,
              "--title-w": `${(() => {
                const t = cols.find((c) => "sticky" in c && c.sticky);
                return t ? widthOf(t) : 0;
              })()}px`,
            } as React.CSSProperties
          }
        >
          <colgroup>
            {cols.map((c) => (
              <col key={c.id} style={{ width: widthOf(c) }} />
            ))}
          </colgroup>
          <thead>
            <tr className="h1">
              {gen.map((c) => (
                <th
                  key={c.id}
                  rowSpan={2}
                  className={`gen-head ${c.sticky ? "sticky-col" : ""}`}
                  title={c.field.name}
                >
                  <span className="th-label">
                    {c.field.role === "title" ? "Fonte" : c.field.name}
                  </span>
                  <span
                    className="resizer"
                    onMouseDown={(e) => startResize(c, e)}
                  />
                </th>
              ))}
              {cats.map((cat) => {
                const span = subs.filter((s) => s.cat.id === cat.id).length;
                const hex = data.colors.find((x) => x.id === cat.color_id)?.hex;
                return (
                  <th
                    key={cat.id}
                    colSpan={span}
                    className="cat-head"
                    style={{
                      background: hex ?? "#e8e8e8",
                      color: contrastText(hex),
                    }}
                  >
                    <div className="cat-head-inner">
                      <span className="cat-label">
                        <button
                          className="cat-toggle"
                          onClick={() =>
                            useStore
                              .getState()
                              .updateCategory(cat.id, {
                                collapsed: !cat.collapsed,
                              })
                          }
                          title={
                            cat.collapsed
                              ? "Expandir os campos desta categoria"
                              : "Recolher os campos desta categoria"
                          }
                        >
                          <Icon
                            name={
                              cat.collapsed ? "chevronRight" : "chevronDown"
                            }
                            size={14}
                          />
                        </button>
                        <span className="cat-name" title={cat.name}>
                          {cat.name}
                        </span>
                      </span>
                      <button
                        className="cat-toggle"
                        onClick={() =>
                          useStore
                            .getState()
                            .updateCategory(cat.id, { hidden: true })
                        }
                        title="Ocultar esta categoria (os dados não são apagados)"
                      >
                        <Icon name="eyeOff" size={14} />
                      </button>
                    </div>
                  </th>
                );
              })}
            </tr>
            <tr className="h2">
              {subs.map((c) => {
                const hex = data.colors.find(
                  (x) => x.id === c.cat.color_id,
                )?.hex;
                return (
                  <th
                    key={c.id}
                    className={`sub-head ${c.groupStart ? "group-start" : ""}`}
                    style={{ background: softTint(hex, 0.45) }}
                    title={c.sub.label}
                  >
                    <span className="th-label">{c.sub.label}</span>
                    <span
                      className="resizer"
                      onMouseDown={(e) => startResize(c, e)}
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          {result.sources.map((s) =>
            windowed && !near.has(s.id) ? (
              <tbody
                key={s.id}
                className="block placeholder"
                id={`block-${s.id}`}
                data-source={s.id}
              >
                <tr
                  style={{
                    height:
                      heights.current.get(s.id) ??
                      Math.max(150, (bySource.get(s.id)?.length ?? 1) * 84),
                  }}
                >
                  <td colSpan={cols.length} />
                </tr>
              </tbody>
            ) : (
              <SourceBlock
                key={s.id}
                source={s}
                excerpts={bySource.get(s.id) ?? []}
                gen={gen}
                subs={subs}
                data={data}
                onOpenSource={setDrawerSource}
                onNewExcerpt={setNewExcerptFor}
                onOpenExcerpt={setOpenExcerpt}
              />
            ),
          )}
        </table>
        {result.active && result.sources.length === 0 && (
          <div className="empty-state">
            <p>Nenhum trecho ou fonte corresponde aos filtros.</p>
            <button
              className="btn"
              onClick={() => useStore.getState().clearFilters()}
            >
              Limpar filtros
            </button>
          </div>
        )}
        {data.sources.length === 0 && (
          <div className="empty-state">
            <p>Nenhuma fonte ainda.</p>
            <button className="btn primary" onClick={() => void addSource()}>
              <Icon name="plus" /> Adicionar a primeira fonte
            </button>
          </div>
        )}
      </div>

      {(collapsedCats.length > 0 ||
        hiddenCats.length > 0 ||
        hiddenSubs.length > 0) && (
        <div className="review-foot">
          {hiddenSubs.length > 0 && (
            <span>
              Campos recolhidos:{" "}
              <strong>{hiddenSubs.map((s) => s.label).join(" • ")}</strong>
            </span>
          )}
          {collapsedCats.length > 0 && (
            <span>
              Categorias recolhidas:{" "}
              <strong>{collapsedCats.map((c) => c.name).join(" • ")}</strong>
            </span>
          )}
          {hiddenCats.length > 0 && (
            <span>
              Categorias ocultas:{" "}
              {hiddenCats.map((c) => (
                <button
                  key={c.id}
                  className="chip"
                  onClick={() =>
                    useStore.getState().updateCategory(c.id, { hidden: false })
                  }
                  title="Mostrar de novo"
                >
                  {c.name} <Icon name="eye" size={12} />
                </button>
              ))}
            </span>
          )}
        </div>
      )}

      {drawerSource && (
        <SourceDrawer
          sourceId={drawerSource}
          onClose={() => setDrawerSource(null)}
        />
      )}
      {newExcerptFor && (
        <NewExcerptModal
          sourceId={newExcerptFor}
          onClose={() => setNewExcerptFor(null)}
        />
      )}
      {openExcerpt && (
        <ExcerptModal
          excerptId={openExcerpt}
          onClose={() => setOpenExcerpt(null)}
        />
      )}
      {showExport && (
        <ExportReviewModal
          result={result}
          onClose={() => setShowExport(false)}
        />
      )}
    </div>
  );
}

interface BlockProps {
  source: Source;
  excerpts: Excerpt[];
  gen: GenCol[];
  subs: SubCol[];
  data: ProjectData;
  onOpenSource: (id: string) => void;
  onNewExcerpt: (id: string) => void;
  onOpenExcerpt: (id: string) => void;
}

function sameArray<T>(a: T[], b: T[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** Um artigo = um bloco. Dados gerais aparecem uma vez, abrangendo todas as linhas de trechos. */
const SourceBlock = memo(
  function SourceBlock(props: BlockProps): ReactNode {
    const { source, excerpts, gen, subs, data } = props;
    const rows: (Excerpt | null)[] = excerpts.length > 0 ? excerpts : [null];
    const colorOf = (cat: Category): string | undefined =>
      data.colors.find((x) => x.id === cat.color_id)?.hex;
    return (
      <tbody
        className="block"
        id={`block-${source.id}`}
        data-source={source.id}
      >
        {rows.map((ex, i) => (
          <tr key={ex?.id ?? "empty"} data-excerpt={ex?.id}>
            {i === 0 &&
              gen.map((c) => (
                <td
                  key={c.id}
                  rowSpan={rows.length}
                  className={`gen-cell ${c.sticky ? "sticky-col" : ""}`}
                >
                  {c.sticky ? (
                    <TitleCell
                      {...props}
                      field={c.field}
                      count={excerpts.length}
                    />
                  ) : (
                    <GeneralCell source={source} field={c.field} data={data} />
                  )}
                </td>
              ))}
            {ex === null
              ? subs.length > 0 && (
                  <td colSpan={subs.length} className="no-excerpts">
                    Ainda sem trechos. Destaque no PDF (Leitura) ou use{" "}
                    <strong>+ Trecho</strong> na coluna da fonte.
                  </td>
                )
              : subs.map((c) => {
                  const filled = ex.category_ids.includes(c.cat.id);
                  const hex = colorOf(c.cat);
                  return (
                    <td
                      key={c.id}
                      className={`sub-cell ${c.groupStart ? "group-start" : ""} ${filled ? "filled" : ""}`}
                      style={{ background: softTint(hex, filled ? 0.3 : 0.14) }}
                    >
                      {filled && (
                        <ExcerptCell
                          excerpt={ex}
                          col={c}
                          data={data}
                          onOpen={props.onOpenExcerpt}
                        />
                      )}
                    </td>
                  );
                })}
          </tr>
        ))}
      </tbody>
    );
  },
  (a, b) =>
    a.source === b.source &&
    sameArray(a.excerpts, b.excerpts) &&
    a.gen === b.gen &&
    a.subs === b.subs &&
    a.data.options === b.data.options &&
    a.data.colors === b.data.colors &&
    a.data.fields === b.data.fields &&
    a.data.highlights === b.data.highlights,
);

function TitleCell(
  props: BlockProps & { field: FieldDef; count: number },
): ReactNode {
  const { source, field, data } = props;
  const setValue = useStore((s) => s.setSourceValue);
  const value = source.values[field.id];
  const short = sourceShortLabel(data, source);
  return (
    <div className="title-cell">
      <EditableText
        className="title-text"
        value={typeof value === "string" ? value : ""}
        placeholder="Sem título — clique para escrever"
        onCommit={(v) => setValue(source.id, field.id, v)}
      />
      {short && <div className="short-label">{short}</div>}
      <div className="title-actions">
        <button
          className="btn tiny"
          onClick={() => props.onNewExcerpt(source.id)}
          title="Registrar um trecho manualmente"
        >
          <Icon name="plus" size={12} /> Trecho
        </button>
        <button
          className="btn tiny ghost"
          onClick={() => props.onOpenSource(source.id)}
          title="Abrir a ficha completa da fonte"
        >
          Ficha
        </button>
        <span className="muted tiny-text">{props.count} trecho(s)</span>
      </div>
    </div>
  );
}

function GeneralCell({
  source,
  field,
  data,
}: {
  source: Source;
  field: FieldDef;
  data: ProjectData;
}): ReactNode {
  const setValue = useStore((s) => s.setSourceValue);
  const value = source.values[field.id];
  const [editing, setEditing] = useState(false);
  const save = (v: Parameters<typeof setValue>[2]): void =>
    setValue(source.id, field.id, v);

  switch (field.type) {
    case "select":
      return (
        <SelectInput
          value={typeof value === "string" ? value : null}
          options={optionsFor(data, field.id)}
          onChange={save}
        />
      );
    case "yesno":
      return <YesNoInput value={value ?? null} onChange={save} />;
    case "reference": {
      const r = referenceFor(data, source);
      const pend = pendingNames(data, r);
      return (
        <div className="ref-cell">
          <span className="ref-cell-text">
            <RefText r={r} />
          </span>
          {r.manual && (
            <span
              className={`badge ${r.stale ? "warn" : "subtle"}`}
              title={
                r.stale
                  ? "Referência manual: os dados da fonte mudaram depois"
                  : "Referência escrita à mão"
              }
            >
              manual{r.stale ? " ⚠" : ""}
            </span>
          )}
          {pend.length > 0 && (
            <span className="badge warn" title={`Faltam: ${pend.join(", ")}`}>
              {pend.length} pendência{pend.length > 1 ? "s" : ""}
            </span>
          )}
        </div>
      );
    }
    case "authors":
    case "date":
      return (
        <>
          <div
            className={`cell-text ${displayValue(field, value, data) ? "" : "empty"}`}
            tabIndex={0}
            onClick={() => setEditing(true)}
            onKeyDown={(e) => e.key === "Enter" && setEditing(true)}
          >
            {displayValue(field, value, data) || ""}
          </div>
          {editing && (
            <Modal
              title={field.name}
              onClose={() => setEditing(false)}
              width={field.type === "authors" ? 620 : 420}
            >
              {field.type === "authors" ? (
                <AuthorsInputs value={value ?? null} onChange={save} />
              ) : (
                <DateInputs value={value ?? null} onChange={save} />
              )}
              {field.type === "date" && (
                <p className="muted small">
                  Preencha só o que a fonte informa: datas incompletas ficam
                  incompletas.
                </p>
              )}
            </Modal>
          )}
        </>
      );
    case "url":
      return (
        <div className="url-cell">
          <EditableText
            value={typeof value === "string" ? value : ""}
            onCommit={save}
          />
          {typeof value === "string" && /^https?:\/\//.test(value) && (
            <a
              className="icon-btn"
              href={value}
              target="_blank"
              rel="noreferrer"
              title="Abrir página original"
            >
              <Icon name="link" size={13} />
            </a>
          )}
        </div>
      );
    default:
      return (
        <EditableText
          value={typeof value === "string" ? value : ""}
          multiline={field.type === "longtext"}
          expandTitle={field.name}
          onCommit={save}
        />
      );
  }
}

function ExcerptCell(props: {
  excerpt: Excerpt;
  col: SubCol;
  data: ProjectData;
  onOpen: (id: string) => void;
}): ReactNode {
  const { excerpt: ex, col, data } = props;
  const update = useStore((s) => s.updateExcerpt);
  const setValue = useStore((s) => s.setExcerptValue);
  const key = col.sub.key;

  if (key === "text") {
    const others = ex.category_ids.filter((id) => id !== col.cat.id);
    const unmarked =
      !!ex.anchor && !data.highlights.some((h) => h.excerpt_id === ex.id);
    return (
      <div className="excerpt-cell">
        <button
          className="excerpt-text"
          onClick={() => props.onOpen(ex.id)}
          title="Abrir o trecho"
        >
          <span className="quote">{excerptText(ex)}</span>
          <span className="excerpt-meta">
            {pageLabel(ex) && <span className="badge">{pageLabel(ex)}</span>}
            {ex.is_manual && <span className="badge subtle">manual</span>}
            {ex.anchor?.ocr && (
              <span
                className="badge subtle"
                title="Texto reconhecido por OCR: confira a transcrição"
              >
                OCR
              </span>
            )}
            {unmarked && <span className="badge subtle">sem marcação</span>}
            {ex.text_corrected != null && (
              <span className="badge subtle">corrigido</span>
            )}
            {others.map((id) => {
              const cat = data.categories.find((c) => c.id === id);
              const hex = data.colors.find((x) => x.id === cat?.color_id)?.hex;
              return cat ? (
                <span
                  key={id}
                  className="dot"
                  style={{ background: hex }}
                  title={`Também em: ${cat.name}`}
                />
              ) : null;
            })}
          </span>
        </button>
        {ex.source_file_id && (
          <button
            className="to-pdf"
            title="Abrir a passagem no PDF"
            onClick={() =>
              useStore.getState().openInReader(ex.source_file_id!, ex.id)
            }
          >
            PDF
          </button>
        )}
      </div>
    );
  }
  if (key === "objective") {
    return (
      <SelectInput
        value={ex.objective_id}
        options={optionsFor(data, "objectives")}
        onChange={(v) => update(ex.id, { objective_id: v })}
      />
    );
  }
  if (key === "comment" || key === "synthesis" || key === "cross_note") {
    return (
      <EditableText
        value={ex[key]}
        multiline
        expandTitle={col.sub.label}
        onCommit={(v) => update(ex.id, { [key]: v })}
      />
    );
  }
  const field = col.sub.field;
  if (field) {
    const v = ex.values[field.id];
    if (field.type === "yesno")
      return (
        <YesNoInput
          value={v ?? null}
          onChange={(nv) => setValue(ex.id, field.id, nv)}
        />
      );
    if (field.type === "select")
      return (
        <SelectInput
          value={typeof v === "string" ? v : null}
          options={optionsFor(data, field.id)}
          onChange={(nv) => setValue(ex.id, field.id, nv)}
        />
      );
    return (
      <EditableText
        value={typeof v === "string" ? v : ""}
        multiline
        expandTitle={field.name}
        onCommit={(nv) => setValue(ex.id, field.id, nv)}
      />
    );
  }
  return null;
}
