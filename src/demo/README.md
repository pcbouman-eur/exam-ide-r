# Demo exam: forecasting wine demand

You are a planner at a drinks company. Production and stock are planned from a forecast of
demand, and you are asked how good that forecast can be. This takes about 30 minutes.

Work in [exam.R](exam.R).

## The data

**Wine sales.** `wineind`, from the `forecast` package: total Australian wine sales by wine
makers in bottles of up to 1 litre, monthly from January 1980 to August 1994.

**A new drink.** [planner_forecasts.csv](planner_forecasts.csv) has three years of a second,
*fictional* product. The numbers were made up for this exercise.

| Column | Meaning |
|---|---|
| `month` | Year and month |
| `actual` | Demand that occurred |
| `system_forecast` | Forecast of the planning software, one month ahead |
| `planner_forecast` | The same forecast after the planner adjusted it |

## Questions

1. **Purpose and horizon.** Who in the company uses a forecast of wine sales, and how far
   ahead do they need it?
2. **Information.** Plot the series. Describe the trend, the season and any unusual values.
3. **Methods.** Keep the last 24 months apart as a test set. On the earlier months, fit a
   seasonal naive method, Holt-Winters exponential smoothing and an ARIMA model.
4. **Evaluation.** Compare the accuracy of the three forecasts on the test set. Which would
   you choose, and why?
5. **Value and behaviour.** Did the planner's adjustments improve on the system forecast? Are
   the planner's forecasts biased?
