import { memo, forwardRef } from "react";

export const Card = memo(({ title }: { title: string }) => {
  return <div>{title}</div>;
});

export const Input = forwardRef(function Input(props: P, ref) {
  return <input ref={ref} />;
});

export default function App(): JSX.Element {
  return <><Card title="x" /></>;
}

const helper = () => 1;

export function Widget() { return null; }
