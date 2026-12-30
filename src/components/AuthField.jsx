import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export default function AuthField({ field, error, prefix }) {
    const [name, label, autoComplete] = field;
    const secret = autoComplete.endsWith("-password");
    const [visible, setVisible] = useState(false);
    const id = prefix + "-" + name;
    const hint = name === "password" && autoComplete === "new-password" && !error;
    return (
        <div className="signup-field">
            <label htmlFor={id}>{label}</label>
            <div className="signup-input">
                <input id={id} name={name} autoComplete={autoComplete} required
                    type={secret && !visible ? "password" : name === "email" ? "email" : "text"}
                    aria-invalid={!!error} aria-describedby={error || hint ? id + "-help" : undefined} />
                {secret && (
                    <button type="button" aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
                        onClick={() => setVisible(!visible)}>
                        {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                    </button>
                )}
            </div>
            {(error || hint) && (
                <p id={id + "-help"} className={error ? "signup-error" : undefined}>
                    {error || "At least 8 characters, up to 72 UTF-8 bytes."}
                </p>
            )}
        </div>
    );
}
