# Use AWS Lambda Python base image
FROM public.ecr.aws/lambda/python:3.11

# Set the working directory to Lambda's task root
WORKDIR ${LAMBDA_TASK_ROOT}

# Install system dependencies for Manim and FFmpeg
# We use Amazon Linux 2 (provided by the base image)
RUN yum update -y && \
    yum install -y \
    gcc \
    gcc-c++ \
    make \
    cairo-devel \
    pango-devel \
    libffi-devel \
    mesa-libGL-devel \
    pkgconf-pkg-config \
    python3-devel \
    wget \
    tar \
    xz

# Install FFmpeg (static build for simplicity on Amazon Linux)
RUN wget https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz && \
    tar xvf ffmpeg-release-amd64-static.tar.xz && \
    mv ffmpeg-*-static/ffmpeg /usr/local/bin/ && \
    mv ffmpeg-*-static/ffprobe /usr/local/bin/ && \
    rm -rf ffmpeg-release-amd64-static.tar.xz ffmpeg-*-static

# Upgrade pip and install build dependencies
RUN pip install --no-cache-dir --upgrade pip setuptools wheel

# Install Manim and other dependencies
# Note: manim requires a lot of dependencies. We include 'manim' here.
# Note: texlive is not included here as it is extremely large (~5GB). 
# Small MathTex rendering might fail without it.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && \
    pip install --no-cache-dir manim

# Copy all backend files
COPY . .

# Set environment variables for Manim/Matplotlib
ENV HOME=/tmp
ENV XDG_CACHE_HOME=/tmp/.cache
ENV MPLCONFIGDIR=/tmp/.config/matplotlib

# Set the handler
CMD [ "lambda_handler.handler" ]
