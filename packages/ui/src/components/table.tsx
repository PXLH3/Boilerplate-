import type { ComponentProps } from "react";
import { cn } from "../lib/utils.ts";

/** Table that scrolls sideways on a small screen instead of breaking the page. */
export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn("w-full text-left text-sm", className)} {...props} />
    </div>
  );
}

/** Header cell. */
export function Th({ className, ...props }: ComponentProps<"th">) {
  return <th className={cn("px-3 py-2 font-medium text-muted-foreground", className)} {...props} />;
}

/** Cell with data. */
export function Td({ className, ...props }: ComponentProps<"td">) {
  return <td className={cn("border-t px-3 py-2 align-top", className)} {...props} />;
}
