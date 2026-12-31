export default function Image({
  unoptimized = false,
  priority = false,
  fill = false,
  style = undefined,
  ...props
}) {
  return (
    <img
      {...props}
      style={
        fill
          ? {
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              ...style,
            }
          : style
      }
    />
  );
}
