export default function FilePicker({
  accept,
  multiple = false,
  onChange,
  selectedFiles = [],
  buttonLabel = 'Choose file',
  disabled = false,
}) {
  const fileNames = selectedFiles.map((file) => file.name).join(', ');

  return (
    <label className="file-picker">
      <input
        className="file-picker-input"
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={onChange}
        disabled={disabled}
      />
      <span className="btn btn-ghost btn-sm">{buttonLabel}</span>
      <span className="file-picker-name">{fileNames || 'No file selected'}</span>
    </label>
  );
}
