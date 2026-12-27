import type { ComponentProps } from "react";
import { cn } from "../lib/utils.ts";

/**
 * Table. On a phone, each row becomes a block and each cell shows its `label`, so nothing is cut.
 * Give every `Td` the text of its column header as `label`, except for a column without header.
 */
export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="w-full overflow-x-auto">
      <table
        className={cn(
          "w-full text-left text-sm max-sm:block max-sm:[&_tbody]:block max-sm:[&_thead]:sr-only max-sm:[&_tr]:block max-sm:[&_tr]:border-t max-sm:[&_tr]:py-2",
          className,
        )}
        {...props}
      />
    </div>
  );
}

/** Header cell. */
export function Th({ className, ...props }: ComponentProps<"th">) {
  return <th className={cn("px-3 py-2 font-medium text-muted-foreground", className)} {...props} />;
}

/** Cell with data. `label` names it on a phone, where the header row is hidden. */
export function Td({ className, label, ...props }: ComponentProps<"td"> & { label?: string }) {
  return (
    <td
      data-label={label}
      className={cn(
        "border-t px-3 py-2 align-top max-sm:block max-sm:border-0 max-sm:px-0 max-sm:py-1 max-sm:text-left max-sm:break-words max-sm:data-[label]:before:block max-sm:data-[label]:before:text-muted-foreground max-sm:data-[label]:before:content-[attr(data-label)]",
        className,
      )}
      {...props}
    />
  );
}
