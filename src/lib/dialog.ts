/**
 * Themed replacement for React Native's `Alert.alert`, with the same arguments.
 * Requests queue up here and `DialogHost` draws them one at a time.
 */
export type DialogButton = { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
export type DialogRequest = { id: number; title: string; message?: string; buttons: DialogButton[] };

let queue: DialogRequest[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function showAlert(title: string, message?: string, buttons?: DialogButton[]) {
  // The same notice twice in a row (several failed downloads, say) is shown once.
  const last = queue[queue.length - 1];
  if (!buttons && last && last.title === title && last.message === message) return;
  queue = [...queue, { id: nextId++, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] }];
  emit();
}

export const currentDialog = (): DialogRequest | undefined => queue[0];

export function subscribeDialogs(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Removes the dialog, then runs the chosen action. A second press does nothing. */
export function closeDialog(id: number, button?: DialogButton) {
  if (queue[0]?.id !== id) return;
  queue = queue.slice(1);
  emit();
  button?.onPress?.();
}
