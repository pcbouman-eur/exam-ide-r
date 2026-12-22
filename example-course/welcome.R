# Welcome! This script came with the course files.
# Put the cursor on a line and press Ctrl+Enter to run it.

cars_data <- read.csv("data/cars.csv")
head(cars_data)
summary(cars_data)

plot(cars_data$speed, cars_data$dist, main = "Stopping distance", xlab = "Speed", ylab = "Distance")
abline(lm(dist ~ speed, data = cars_data), col = "red")

library(ggplot2)
ggplot(cars_data, aes(speed, dist)) + geom_point() + geom_smooth(method = "lm")
