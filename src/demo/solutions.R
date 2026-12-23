# Model answers, for testing the exam. Because of its name, this file is not
# selected for the handout.

library(forecast)

wine <- forecast::wineind
planner <- read.csv("planner_forecasts.csv")

# Question 1
# For example: production planning and purchasing of bottles need some months,
# budgeting needs about a year, and transport needs only a few weeks.

# Question 2
plot(wine, ylab = "Sales", main = "Australian wine sales")
seasonplot(wine)
# Sales peak in December and are low in January, with a second high period in the
# middle of the year.

# Question 3
train <- window(wine, end = c(1992, 8))
test <- window(wine, start = c(1992, 9))
h <- length(test)

fc_naive <- snaive(train, h = h)
fc_hw <- forecast(HoltWinters(train, seasonal = "multiplicative"), h = h)
fc_arima <- forecast(auto.arima(train), h = h)

# Question 4
measures <- c("RMSE", "MAE", "MAPE")
rbind(
  seasonal_naive = accuracy(fc_naive, test)["Test set", measures],
  holt_winters = accuracy(fc_hw, test)["Test set", measures],
  arima = accuracy(fc_arima, test)["Test set", measures]
)

# Holt-Winters has the lowest RMSE, ARIMA the lowest MAE and MAPE. The two are close,
# and both beat the seasonal naive method. Either choice is fine if it is argued: RMSE
# weighs large errors more heavily, which matters if running out of stock is costly.

# Question 5
error_system <- planner$actual - planner$system_forecast
error_planner <- planner$actual - planner$planner_forecast

# Mean error: far from zero means biased. Negative means forecasting too high.
c(system = mean(error_system), planner = mean(error_planner))
# Mean absolute percentage error
c(system = mean(abs(error_system) / planner$actual),
  planner = mean(abs(error_planner) / planner$actual)) * 100
t.test(error_planner)
# The adjustments made the forecast worse: the percentage error rises from about 5% to
# about 9%. The planner is biased: on average 68 units too high, clearly different from 0.
