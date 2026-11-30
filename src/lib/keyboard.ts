// Whether the on-screen keyboard is open, so the floating tab bar can step aside while typing.
import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

const isTextField = (el: Element | null) =>
  !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable);

export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') {
      // Browsers don't report the keyboard; on a phone, a focused text field means it's up.
      if (typeof document === 'undefined') return;
      const onIn = (e: FocusEvent) => { if (isTextField(e.target as Element)) setOpen(true); };
      // focusout fires before focus moves to the next field, so check where focus landed.
      const onOut = () => setTimeout(() => setOpen(isTextField(document.activeElement)), 0);
      document.addEventListener('focusin', onIn);
      document.addEventListener('focusout', onOut);
      return () => { document.removeEventListener('focusin', onIn); document.removeEventListener('focusout', onOut); };
    }
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return open;
}
