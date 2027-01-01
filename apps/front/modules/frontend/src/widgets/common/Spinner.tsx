import "./Spinner.css";

interface ISpinnerProps {
    /** Fills the parent with a centered spinner */
    fill?: boolean;
    size?: number;
}

/** Loading indicator: a thin accent ring */
export const Spinner = ({ fill = false, size = 28 }: ISpinnerProps) => {
    const ring = (
        <span
            role="progressbar"
            aria-label="Loading"
            className="spinner"
            style={{ width: size, height: size }}
        />
    );
    if (!fill) {
        return ring;
    }
    return <div className="spinner-fill">{ring}</div>;
};

export default Spinner;
