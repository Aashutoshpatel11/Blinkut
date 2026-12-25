FROM maven:3.9.9-eclipse-temurin-21-alpine AS build
ARG MODULE
WORKDIR /workspace

# Copy POMs first for dependency caching
COPY pom.xml .
COPY common-lib/pom.xml common-lib/
COPY catalog-service/pom.xml catalog-service/
COPY inventory-service/pom.xml inventory-service/
COPY checkout-service/pom.xml checkout-service/
COPY notification-worker/pom.xml notification-worker/
COPY ai-ops-service/pom.xml ai-ops-service/

# Copy source and build only the target module + common-lib
COPY common-lib/src common-lib/src
COPY ${MODULE}/src ${MODULE}/src

RUN mvn -pl ${MODULE} -am clean package -DskipTests

FROM eclipse-temurin:21-jre-alpine
ARG MODULE
WORKDIR /app

COPY --from=build /workspace/${MODULE}/target/*.jar app.jar

ENV JAVA_TOOL_OPTIONS="-Xmx512m -XX:+UseG1GC"
ENTRYPOINT ["java", "-jar", "/app/app.jar"]