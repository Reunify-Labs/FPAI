# Use AWS Lambda Python base image
FROM python:3.11-slim

# Install system dependencies required for Manim and PyAV
RUN apt-get update && apt-get install -y \
    ffmpeg \
    build-essential \
    cmake \
    automake \
    libtool \
    libcurl4-openssl-dev \
    libcairo2-dev \
    libpango1.0-dev \
    texlive-latex-base \
    texlive-fonts-recommended \
    texlive-latex-extra \
    dvisvgm \
    pkg-config \
    python3-dev \
    && rm -rf /var/lib/apt/lists/*

# Set working directory to Lambda task root
WORKDIR /var/task

# Copy requirements
COPY requirements.txt .

# Upgrade pip and install dependencies
# We also install awslambdaric which is required for custom runtime images
RUN pip install --no-cache-dir --upgrade pip setuptools wheel && \
    pip install --no-cache-dir -r requirements.txt && \
    pip install --no-cache-dir awslambdaric

# Copy function code
COPY . .

# Set environment variables for Lambda
ENV HOME=/tmp
ENV XDG_CACHE_HOME=/tmp
ENV MPLCONFIGDIR=/tmp

# Set the Entrypoint to the AWS Lambda Runtime Interface Client
ENTRYPOINT [ "/usr/local/bin/python", "-m", "awslambdaric" ]

# Set the CMD to your handler
CMD [ "lambda_handler.handler" ]
