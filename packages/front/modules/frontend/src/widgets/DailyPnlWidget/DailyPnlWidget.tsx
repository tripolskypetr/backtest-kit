import { useMemo } from "react";

import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { alpha } from "@mui/material";
import { SxProps } from "@mui/system";

import { formatAmount, PaperView } from "react-declarative";

import { makeStyles } from "../../styles";

import DailyPnlChart from "./components/DailyPnlChart";
import IDailyPnl from "../../model/DailyPnl.model";
import wordForm from "../../utils/wordForm";
import { t } from "../../i18n";

const HEADER_HEIGHT = 56;

const useStyles = makeStyles()({
  container: {
    position: "relative",
    margin: 0,
    padding: 0,
    overflow: "clip",
    display: "flex",
    flexDirection: "column",
  },
  header: {
    height: HEADER_HEIGHT,
    minHeight: HEADER_HEIGHT,
    display: "flex",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
    padding: "0 12px",
  },
  chart: {
    position: "relative",
    flex: 1,
  },
  editor: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  empty: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.5,
  },
});

interface IDailyPnlWidgetProps {
  outlinePaper?: boolean;
  transparentPaper?: boolean;
  items: IDailyPnl[];
  sx?: SxProps;
}

interface IChipProps {
  label: string;
  value: string;
  color?: string;
}

const Chip = ({ label, value, color }: IChipProps) => (
  <Typography
    variant="body2"
    component="span"
    sx={{
      fontWeight: "bold",
      px: 1,
      py: 0.5,
      borderRadius: 1,
      background: alpha(color || "#9e9e9e", 0.15),
      color: color || "text.secondary",
      whiteSpace: "nowrap",
    }}
  >
    <Box component="span" sx={{ color: "text.secondary", mr: 0.5, fontWeight: "normal" }}>
      {label}:
    </Box>
    {value}
  </Typography>
);

export const DailyPnlWidget = ({
  outlinePaper,
  transparentPaper,
  sx,
  items, 
}: IDailyPnlWidgetProps) => {
  const { classes } = useStyles();

  const points = useMemo(
    () => [...items].sort(({ stamp: a }, { stamp: b }) => a - b),
    [items],
  );

  const { total, trades } = useMemo(() => {
    let total = 0;
    let trades = 0;
    for (const { pnl, count } of points) {
      total += pnl;
      trades += count;
    }
    return { total, trades };
  }, [points]);

  const totalColor = total > 0 ? "#2e7d32" : total < 0 ? "#c62828" : "#f9a825";

  return (
    <PaperView outlinePaper={outlinePaper} transparentPaper={transparentPaper} className={classes.container} sx={sx}>
      <Box className={classes.header}>
        <Chip
          label={t("Total PNL")}
          value={`${total >= 0 ? "+" : ""}${formatAmount(total)}$`}
          color={totalColor}
        />
        <Chip
          label={t("Trading days")}
          value={String(points.length)}
        />
        <Chip
          label={t("Closed trades")}
          value={`${trades} ${wordForm(trades, { one: t("trade"), many: t("trades") })}`}
        />
      </Box>
      <Box className={classes.chart}>
        {points.length ? (
          <div className={classes.editor}>
            <DailyPnlChart items={points} />
          </div>
        ) : (
          <div className={classes.empty}>
            <Typography variant="h6">{t("No closed positions yet")}</Typography>
          </div>
        )}
      </Box>
    </PaperView>
  );
};

export default DailyPnlWidget;
