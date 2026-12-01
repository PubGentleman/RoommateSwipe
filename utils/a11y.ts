/**
 * accessibilityState + matching aria-* props. react-native-web 0.21 ignores accessibilityState,
 * so web screen readers never heard "checked/selected/expanded"; RN 0.81 native honours both.
 */
export interface A11yStateInput { checked?: boolean | 'mixed'; selected?: boolean; expanded?: boolean; disabled?: boolean; busy?: boolean }
export function a11yState(st: A11yStateInput) {
  const out: Record<string, unknown> = { accessibilityState: st };
  if (st.checked !== undefined) out['aria-checked'] = st.checked;
  if (st.selected !== undefined) out['aria-selected'] = st.selected;
  if (st.expanded !== undefined) out['aria-expanded'] = st.expanded;
  if (st.disabled !== undefined) out['aria-disabled'] = st.disabled;
  if (st.busy !== undefined) out['aria-busy'] = st.busy;
  return out as { accessibilityState: A11yStateInput } & Record<string, unknown>;
}
