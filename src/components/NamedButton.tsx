"use client";
/**
 * React server-action forms don't include the clicked button's name/value in FormData.
 * This button copies its name/value into a hidden field just before the form submits,
 * so one form can offer several choices (Approve / Reject, Go / No-go, and so on).
 */
export function NamedButton({ name, value, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { name: string; value: string }) {
  return (
    <button
      type="submit"
      {...rest}
      onClick={(e) => {
        const form = e.currentTarget.form;
        if (!form) return;
        let input = form.querySelector<HTMLInputElement>(`input[type=hidden][data-named="${name}"]`);
        if (!input) {
          input = document.createElement("input");
          input.type = "hidden"; input.name = name; input.dataset.named = name;
          form.appendChild(input);
        }
        input.value = value;
      }}
    >{children}</button>
  );
}
