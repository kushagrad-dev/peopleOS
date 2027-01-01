export default function Brand({ size = 34 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5 font-bold tracking-tight">
      <img width={size} height={size} alt="" src="/favicon.svg?v=peopleos1" />
      PeopleOS
    </span>
  );
}
