import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  label?: string;
};

type State = { failed: boolean };

/** Keeps a broken Aura visual from taking down the surrounding page. */
export class AuraVisualBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Aura visual failed", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="img"
        aria-label={this.props.label ?? "Aura"}
        data-testid="aura-visual-fallback"
        data-painted="true"
        className="grid aspect-square w-full place-items-center"
      >
        <div
          className="h-[72%] w-[72%] rounded-full"
          style={{
            background: "radial-gradient(circle at 32% 28%, #ffc37c, #fb507d 46%, #7436b9 78%)",
            boxShadow: "0 0 48px -12px rgba(255, 180, 140, 0.55)",
          }}
        />
      </div>
    );
  }
}
