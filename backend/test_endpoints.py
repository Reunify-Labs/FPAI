
import urllib.request
import urllib.parse
import json
import sys

BASE_URL = "https://sfc3x4krb1.execute-api.us-east-1.amazonaws.com/prod"

def make_request(method, endpoint, data=None):
    url = f"{BASE_URL}{endpoint}"
    headers = {"Content-Type": "application/json"}
    
    req = urllib.request.Request(url, method=method, headers=headers)
    
    if data:
        json_data = json.dumps(data).encode("utf-8")
        req.data = json_data
        
    try:
        import time
        start_time = time.time()
        with urllib.request.urlopen(req) as response:
            elapsed = time.time() - start_time
            status = response.getcode()
            body = response.read().decode("utf-8")
            response_data = json.loads(body)
            
            # If accepted, poll for result
            if status == 202 and "job_id" in response_data:
                print(f"Request accepted (Job ID: {response_data['job_id']}). Polling for result...")
                return poll_job(response_data['job_id'], start_time)
                
            return status, response_data, elapsed
    except urllib.error.HTTPError as e:
        elapsed = time.time() - start_time
        return e.code, {"error": str(e), "body": e.read().decode("utf-8")}, elapsed
    except Exception as e:
        elapsed = time.time() - start_time
        return 500, {"error": str(e)}, elapsed

def poll_job(job_id, start_time):
    """Poll the job endpoint until completion or timeout."""
    import time
    polling_url = f"{BASE_URL}/jobs/{job_id}"
    max_retries = 150  # 750 seconds max (12.5 minutes)
    
    for _ in range(max_retries):
        time.sleep(5)  # Wait 5 seconds between polls
        try:
            req = urllib.request.Request(polling_url)
            with urllib.request.urlopen(req) as response:
                body = json.loads(response.read().decode("utf-8"))
                status = body.get("status")
                
                if status == "COMPLETED":
                    elapsed = time.time() - start_time
                    # Return 200 with the result to mimic synchronous behavior for the test
                    return 200, body.get("result"), elapsed
                elif status == "FAILED":
                    elapsed = time.time() - start_time
                    return 500, {"error": body.get("error")}, elapsed
                else:
                    print(f"Job {job_id} status: {status}...")
                    
        except Exception as e:
            print(f"Polling error: {e}")
            
    elapsed = time.time() - start_time
    # If we get here, it means we timed out
    print(f"Timeout reached after {elapsed} seconds (max_retries={max_retries})")
    
    # Try one last fetch to see current status
    try:
        req = urllib.request.Request(polling_url)
        with urllib.request.urlopen(req) as response:
            body = json.loads(response.read().decode("utf-8"))
            print(f"Final status check: {body.get('status')}")
            if body.get('status') == "completed":
                 return 200, body.get("result"), elapsed
    except Exception:
        pass

    return 504, {"error": "Polling timed out"}, elapsed

def log_result(name, status, result, file, elapsed=None):
    time_str = f" ({elapsed:.2f}s)" if elapsed is not None else ""
    output = f"--- {name}{time_str} ---\nStatus: {status}\nResult: {json.dumps(result, indent=2)}\n\n"
    print(output)
    file.write(output)

def main():
    print(f"Testing endpoints at {BASE_URL}\n")
    
    with open("endpoint_test_results.txt", "w") as f:
        # 1. Health Check
        status, result, elapsed = make_request("GET", "/health")
        log_result("GET /health", status, result, f, elapsed)
        
        # 2. List Tools
        status, result, elapsed = make_request("GET", "/tools")
        log_result("GET /tools", status, result, f, elapsed)
        
        # 3. Start Chat Session
        chat_payload = {
            "question": "What is the capital of France?",
            "user_profile": {
                "user_role": "Tester",
                "knowledge_level": "Beginner",
                "learning_goal": "Practical",
                "learning_style": "Textual",
                "chosen_vibe": "Friendly",
                "other_context": "Testing currently"
            },
            "topic_name": "Geography",
            "model": "meta/llama-3.1-70b-instruct"
        }
        status, result, elapsed = make_request("POST", "/chat", chat_payload)
        log_result("POST /chat", status, result, f, elapsed)
        
        session_id = result.get("session_id")
        
        if session_id:
            # 4. Continue Session
            continue_payload = {
                "session_id": session_id,
                "question": "Tell me more about its history.",
                "topic_name": "History"
            }
            status, result, elapsed = make_request("POST", "/continue", continue_payload)
            log_result("POST /continue", status, result, f, elapsed)
            
            # 5. Get Session Details
            status, result, elapsed = make_request("GET", f"/session?id={session_id}")
            log_result(f"GET /session?id={session_id}", status, result, f, elapsed)
        else:
            print("Skipping dependent tests due to missing session_id")
            f.write("Skipping dependent tests due to missing session_id\n")

        # 6. Search Images
        status, result, elapsed = make_request("GET", "/images?query=Paris&limit=1")
        log_result("GET /images?query=Paris&limit=1", status, result, f, elapsed)

        # 7. Test Video Generation (Math)
        print("Testing Video Generation (this may take longer)...")
        video_payload = {
            "question": "Can you generate an animation of a sine wave?",
            "user_profile": {
                "user_role": "Student",
                "knowledge_level": "Beginner",
                "learning_goal": "Visual",
                "learning_style": "Visual", # Explicitly requesting visual
                "chosen_vibe": "Helpful"
            },
            "topic_name": "Mathematics",
            "model": "meta/llama-3.1-70b-instruct"
        }
        status, result, elapsed = make_request("POST", "/chat", video_payload)
        log_result("POST /chat (Video Request)", status, result, f, elapsed)

        # Attempt to download the video if successful
        if status == 200:
            try:
                # Navigate deep structure: block -> metadata -> tool_results -> [0] -> result -> video_url
                block = result.get("block", {})
                metadata = block.get("metadata", {})
                tool_results = metadata.get("tool_results", [])
                
                video_url = None
                for tr in tool_results:
                    if tr.get("tool_name") == "generate_math_animation":
                        video_url = tr.get("result", {}).get("video_url")
                        break
                
                if video_url:
                    print(f"Polling video download from {video_url} (background rendering)...")
                    output_filename = "generated_video.mp4"
                    downloaded = False
                    for attempt in range(60):
                        try:
                            urllib.request.urlretrieve(video_url, output_filename)
                            print(f"Video successfully downloaded to {output_filename}")
                            f.write(f"\n[SUCCESS] Video downloaded to {output_filename}\n")
                            downloaded = True
                            break
                        except urllib.error.HTTPError as e:
                            if e.code in (404, 403):
                                import time
                                time.sleep(5)
                            else:
                                raise e
                    if not downloaded:
                        print("Timeout waiting for background video to upload.")
                        f.write(f"\n[ERROR] Timeout waiting for background video to upload.\n")
                else:
                    print("No video URL found in response.")
            except Exception as e:
                print(f"Failed to download video: {e}")
                f.write(f"\n[ERROR] Failed to download video: {e}\n")

if __name__ == "__main__":
    main()
