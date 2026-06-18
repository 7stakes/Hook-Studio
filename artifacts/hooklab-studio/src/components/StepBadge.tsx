interface StepBadgeProps {
  n: number;
}

export function StepBadge({ n }: StepBadgeProps) {
  return (
    <span
      aria-label={`Step ${n}`}
      data-testid={`step-badge-${n}`}
      className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary/15 text-primary text-[10px] font-bold shrink-0"
    >
      {n}
    </span>
  );
}

export default StepBadge;
