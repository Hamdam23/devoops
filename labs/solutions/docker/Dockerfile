# syntax=docker/dockerfile:1

# ---- Stage 1: build the jar. Nothing from this stage ships unless we copy it. ----
FROM eclipse-temurin:25-jdk AS build
WORKDIR /src

# Dependencies change rarely, so they get their own layer. Editing Java code does not rebuild it.
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q dependency:go-offline

COPY src/ src/
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q package -DskipTests

# Split the fat jar into layers: libraries on one side, our code on the other.
RUN java -Djarmode=tools -jar target/orders-api.jar extract --layers --destination target/extracted

# ---- Stage 2: the image that runs. No compiler, no source code, no Maven. ----
FROM eclipse-temurin:25-jre
RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin app
WORKDIR /app

COPY --from=build /src/target/extracted/dependencies/ ./
COPY --from=build /src/target/extracted/spring-boot-loader/ ./
COPY --from=build /src/target/extracted/snapshot-dependencies/ ./
COPY --from=build /src/target/extracted/application/ ./

USER 10001
EXPOSE 8080

# Let the heap use 75% of the container memory limit. The rest is for threads, metaspace and buffers.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75"

# The exec form (a JSON array) makes java process 1, so it receives SIGTERM and can stop cleanly.
ENTRYPOINT ["java", "-jar", "orders-api.jar"]
