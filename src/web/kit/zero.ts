/** A page can put a new zero in the same input. Only keep a zero the person
 * is still typing. Wait for insertion so taps, arrows and selections work. */
export function replaceInitialZero(input: HTMLInputElement | null) {
  if (!input) return;
  let typed = "";
  const before = (event: InputEvent) => {
    if (
      event.inputType.startsWith("insert") &&
      input.selectionStart === input.selectionEnd &&
      input.value !== typed &&
      /^0(?:\.0+)?$/.test(input.value)
    ) {
      input.select();
    }
  };
  const edited = () => {
    typed = input.value;
  };
  const left = () => {
    typed = "";
  };
  input.addEventListener("beforeinput", before);
  input.addEventListener("input", edited);
  input.addEventListener("blur", left);
  return () => {
    input.removeEventListener("beforeinput", before);
    input.removeEventListener("input", edited);
    input.removeEventListener("blur", left);
  };
}
