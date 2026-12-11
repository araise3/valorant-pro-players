import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

// 1 … 4 5 6 … 12
function pages(current, total) {
  const set = new Set([1, total, current - 1, current, current + 1].filter((n) => n >= 1 && n <= total));
  const list = [...set].sort((a, b) => a - b);
  const out = [];
  list.forEach((n, i) => {
    if (i > 0 && n - list[i - 1] > 1) out.push("gap" + n);
    out.push(n);
  });
  return out;
}

export function Pager({ page, total, onChange }) {
  if (total <= 1) return null;
  const go = (n) => (e) => { e.preventDefault(); if (n >= 1 && n <= total) onChange(n); };
  return (
    <Pagination>
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious href="#" onClick={go(page - 1)} aria-disabled={page === 1} className={page === 1 ? "pointer-events-none opacity-50" : ""} />
        </PaginationItem>
        {pages(page, total).map((n) =>
          typeof n === "string" ? (
            <PaginationItem key={n} className="max-sm:hidden"><PaginationEllipsis /></PaginationItem>
          ) : (
            <PaginationItem key={n} className={n !== page ? "max-sm:hidden" : ""}>
              <PaginationLink href="#" isActive={n === page} onClick={go(n)}>{n}</PaginationLink>
            </PaginationItem>
          ),
        )}
        <PaginationItem>
          <PaginationNext href="#" onClick={go(page + 1)} aria-disabled={page === total} className={page === total ? "pointer-events-none opacity-50" : ""} />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}
