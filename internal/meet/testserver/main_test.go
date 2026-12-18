package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHandlerLifecycleAndProbe(t *testing.T) {
	t.Parallel()
	var server *httptest.Server
	mux, cleanup := newHandler(func() string { return strings.TrimPrefix(server.URL, "http://") })
	server = httptest.NewServer(mux)
	defer func() {
		cleanup()
		server.Close()
	}()

	res, err := http.Get(server.URL + "/advance?ms=100")
	if err != nil || res.StatusCode != http.StatusConflict {
		t.Fatalf("expected 409 before reset, got %v %v", res, err)
	}
	_ = res.Body.Close()

	res, err = http.Get(server.URL + "/meet")
	if err != nil || res.StatusCode != http.StatusConflict {
		t.Fatalf("expected 409 on /meet before reset, got %v %v", res, err)
	}
	_ = res.Body.Close()

	res, err = http.Get(server.URL + "/advance?ms=-1")
	if err != nil || res.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 on negative advance, got %v %v", res, err)
	}
	_ = res.Body.Close()

	res, err = http.Post(server.URL+"/reset", "", nil)
	if err != nil || res.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on meet reset, got %v %v", res, err)
	}
	_ = res.Body.Close()

	res, err = http.Post(server.URL+"/advance?ms=1000", "", nil)
	if err != nil || res.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on advance, got %v %v", res, err)
	}
	_ = res.Body.Close()

	res, err = http.Get(server.URL + "/probe")
	if err != nil {
		t.Fatalf("probe failed: %v", err)
	}
	body, _ := io.ReadAll(res.Body)
	_ = res.Body.Close()
	if string(body) != "101" {
		t.Fatalf("expected 101 probe status, got %q", string(body))
	}

	res, err = http.Get(server.URL + "/probe?foreign=true")
	if err != nil {
		t.Fatalf("foreign probe failed: %v", err)
	}
	body, _ = io.ReadAll(res.Body)
	_ = res.Body.Close()
	if string(body) != "403" {
		t.Fatalf("expected 403 foreign probe status, got %q", string(body))
	}

	res, err = http.Post(server.URL+"/reset?mode=app", "", nil)
	if err != nil || res.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on app reset, got %v %v", res, err)
	}
	var payload struct {
		ClockBound         bool `json:"clockBound"`
		ConfigurationError bool `json:"configurationError"`
	}
	if err := json.NewDecoder(res.Body).Decode(&payload); err != nil || !payload.ClockBound || payload.ConfigurationError {
		t.Fatalf("unexpected app reset payload: %+v err=%v", payload, err)
	}
	_ = res.Body.Close()

	res, err = http.Post(server.URL+"/advance?ms=500", "", nil)
	if err != nil || res.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on app advance, got %v %v", res, err)
	}
	_ = res.Body.Close()
}

func TestRunStopsOnStdinEOF(t *testing.T) {
	t.Parallel()
	var out bytes.Buffer
	if err := run("127.0.0.1:0", strings.NewReader(""), &out); err != nil {
		t.Fatalf("run failed: %v", err)
	}
	if !strings.HasPrefix(out.String(), "http://127.0.0.1:") {
		t.Fatalf("unexpected address output: %q", out.String())
	}
}
